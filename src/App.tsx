import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  Film,
  Download,
  Eye,
  EyeOff,
  Trash2,
  Menu,
  X,
  Sun,
  Moon,
  Scissors,
} from "lucide-react";
import { VideoPlayer } from "./components/VideoPlayer";
import { SubtitleCard } from "./components/SubtitleCard";
import { parseAss, serializeAss, mergeTags, type AssDoc } from "./lib/ass";
import {
  saveDoc,
  loadDoc,
  saveMeta,
  loadMeta,
  clearAll,
} from "./lib/storage";

/**
 * Mobile devices need a larger playback End-offset because their pause()
 * + audio-output buffering lag is bigger than desktop (see memory). Pick a
 * sensible per-platform default; the user can still override it (persisted).
 */
function detectPlatformEndOffset(): number {
  if (typeof navigator === "undefined") return 0.1;
  const ua = navigator.userAgent || "";
  const isMobile =
    /Android|iPhone|iPod/i.test(ua) ||
    // iPadOS reports as "Macintosh" but has touch points.
    (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return isMobile ? 0.2 : 0.1;
}
const PLATFORM_END_OFFSET = detectPlatformEndOffset();

export default function App() {
  const [doc, setDoc] = useState<AssDoc | null>(null);
  const [fileName, setFileName] = useState("subtitles.ass");
  const [hideTags, setHideTags] = useState(true);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | undefined>();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [loop, setLoop] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  // Stop this many seconds before each line's end. A small lead is needed
  // because pause() is async + video is frame-based, so detection-to-stop
  // always overshoots; the default is auto-picked per platform (desktop 0.1,
  // mobile 0.2) and the user can still override it.
  const [endOffset, setEndOffset] = useState(PLATFORM_END_OFFSET);

  const videoRef = useRef<HTMLVideoElement>(null);
  const assInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  // Track loop window so the timeupdate handler can enforce it.
  const loopWindow = useRef<{ start: number; end: number } | null>(null);

  /* ---------------- Restore session on load ---------------- */
  useEffect(() => {
    (async () => {
      const [savedDoc, savedMeta] = await Promise.all([loadDoc(), loadMeta()]);
      if (savedDoc) setDoc(savedDoc);
      if (savedMeta) {
        setFileName(savedMeta.fileName);
        setHideTags(savedMeta.hideTags);
        setVideoFileName(savedMeta.videoFileName);
        if (savedMeta.theme) setTheme(savedMeta.theme);
        let off = savedMeta.endOffset;
        // One-time migration: replace the legacy single 0.2 default with this
        // platform's default. Guarded by a flag so a deliberately-chosen value
        // isn't reverted later.
        if (savedMeta.offsetDefaultBumped !== true && off === 0.2) {
          off = PLATFORM_END_OFFSET;
        }
        if (typeof off === "number") setEndOffset(off);
      }
      setRestored(true);
    })();
  }, []);

  /* ---------------- Persist meta when it changes ---------------- */
  useEffect(() => {
    if (!restored) return;
    void saveMeta({
      fileName,
      hideTags,
      videoFileName,
      theme,
      endOffset,
      offsetDefaultBumped: true,
    });
  }, [fileName, hideTags, videoFileName, theme, endOffset, restored]);

  /* ---------------- Apply theme class to <html> ---------------- */
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
  }, [theme]);

  /* ---------------- Revoke object URLs to avoid leaks ---------------- */
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  /* ---------------- File handlers ---------------- */
  const handleAssFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseAss(text);
    setDoc(parsed);
    setFileName(file.name);
    setActiveIndex(null);
    await saveDoc(parsed);
  };

  const handleVideoFile = (file: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setVideoFileName(file.name);
  };

  /* ---------------- Editing + auto-save ---------------- */
  const handleChangeText = useCallback(
    (index: number, cleanValue: string) => {
      setDoc((prev) => {
        if (!prev) return prev;
        const events = prev.events.slice();
        const ev = events[index];
        // If tags are hidden, merge the user's clean edit back with the
        // original tag blocks so effects survive export. Otherwise the
        // textarea already contains the full (tagged) text.
        const newText = hideTags ? mergeTags(ev.text, cleanValue) : cleanValue;
        events[index] = { ...ev, text: newText };
        const next = { ...prev, events };
        // Fire-and-forget persistence on every keystroke (non-blocking).
        void saveDoc(next);
        return next;
      });
    },
    [hideTags]
  );

  /* ---------------- Synchronization ---------------- */
  const seekToIndex = useCallback(
    (index: number, autoplay: boolean) => {
      const ev = doc?.events[index];
      const v = videoRef.current;
      if (!ev || !v) return;
      const target = ev.startSec;
      // Stop early by `endOffset` since source end times tend to run late.
      // Tiny 0.01s floor so a very short line can't end before it starts.
      const effEnd = Math.max(target + 0.01, ev.endSec - endOffset);
      loopWindow.current = { start: target, end: effEnd };

      // Seek then play, BOTH synchronously inside the tap's user gesture.
      // Mobile (esp. iOS) only keeps audio in sync when play() runs directly
      // in the gesture; deferring it to a 'seeked' callback leaves the gesture
      // context and makes the phone play from the wrong spot / lose audio sync.
      // (The old desktop "drift" was actually the timeupdate-based auto-pause
      // overrunning — that's now fixed with the rAF loop below.)
      v.currentTime = target;
      if (autoplay) void v.play();
    },
    [doc, endOffset]
  );

  // Focusing/typing in a card only highlights it — it must NOT move or play
  // the video, so the user can edit text without interruption.
  const handleFocus = useCallback((index: number) => {
    setActiveIndex(index);
  }, []);

  // Playback is triggered ONLY by the explicit Play button on a card.
  const handleSeekButton = useCallback(
    (index: number) => {
      setActiveIndex(index);
      seekToIndex(index, true);
    },
    [seekToIndex]
  );

  // Enforce loop / auto-pause at the end of the active line.
  //
  // NOTE: we poll with requestAnimationFrame (~60Hz) instead of the video's
  // 'timeupdate' event. 'timeupdate' only fires ~4Hz (every 200-250ms), so it
  // detects the end too late and the video overruns into the next line — very
  // visible when end1 == start2. rAF stops precisely at the target time.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const w = loopWindow.current;
      if (!w || v.paused) return;
      if (v.currentTime >= w.end) {
        if (loop) {
          v.currentTime = w.start;
        } else {
          v.pause();
          // Snap back if we overshot, so the paused frame lands just before the
          // line end and never sits inside the next line.
          if (v.currentTime > w.end) {
            v.currentTime = Math.max(w.start, w.end - 0.001);
          }
          loopWindow.current = null;
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [loop, videoUrl]);

  /* ---------------- Export ---------------- */
  const handleExport = () => {
    if (!doc) return;
    const out = serializeAss(doc);
    const blob = new Blob([out], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName.replace(/\.ass$/i, "") + ".edited.ass";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    if (!confirm("Clear the current subtitle session? This cannot be undone.")) {
      return;
    }
    await clearAll();
    setDoc(null);
    setActiveIndex(null);
    setFileName("subtitles.ass");
  };

  const eventCount = doc?.events.length ?? 0;
  const editedCount = useMemo(
    () => doc?.events.filter((e) => e.text !== e.originalText).length ?? 0,
    [doc]
  );

  return (
    <div className="flex flex-col h-full max-w-[640px] mx-auto bg-slate-100 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      {/* ===== Sticky top: video + controls ===== */}
      <header className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <FileText size={16} className="text-purple-500 dark:text-purple-400" />
            ASS Editor
            <span className="text-xs text-slate-500 font-normal truncate max-w-[140px]">
              {fileName}
            </span>
          </h1>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="p-2 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Toggle light/dark theme"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="p-2 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Toggle menu"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        <VideoPlayer
          ref={videoRef}
          src={videoUrl}
          loop={loop}
          onToggleLoop={() => setLoop((l) => !l)}
          onPickVideo={() => videoInputRef.current?.click()}
          events={doc?.events ?? []}
        />

        {/* Collapsible controls */}
        {menuOpen && (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => assInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-3 py-2 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-sm"
            >
              <FileText size={16} /> Load .ass
            </button>
            <button
              onClick={() => videoInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-3 py-2 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-sm"
            >
              <Film size={16} /> Load video
            </button>
            <button
              onClick={() => setHideTags((h) => !h)}
              className="flex items-center justify-center gap-2 px-3 py-2 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-sm"
            >
              {hideTags ? <EyeOff size={16} /> : <Eye size={16} />}
              {hideTags ? "Tags hidden" : "Tags shown"}
            </button>
            <button
              onClick={handleExport}
              disabled={!doc}
              className="flex items-center justify-center gap-2 px-3 py-2 rounded bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-sm"
            >
              <Download size={16} /> Export
            </button>
            <label className="col-span-2 flex items-center gap-2 px-3 py-2 rounded bg-slate-200 dark:bg-slate-700 text-sm">
              <span className="flex items-center gap-1">
                <Scissors size={16} /> End offset
              </span>
              <input
                type="number"
                min={0}
                step={0.01}
                value={endOffset}
                onChange={(e) => {
                  const n = parseFloat(e.target.value);
                  setEndOffset(Number.isFinite(n) && n >= 0 ? n : 0);
                }}
                className="ml-auto w-20 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 px-2 py-1 text-right tabular-nums outline-none focus:border-purple-500"
              />
              <span className="text-slate-500 dark:text-slate-400">s early</span>
            </label>
            <button
              onClick={handleClear}
              className="col-span-2 flex items-center justify-center gap-2 px-3 py-2 rounded bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-900/50 dark:hover:bg-red-800/60 dark:text-red-200 text-sm"
            >
              <Trash2 size={16} /> Clear session
            </button>
          </div>
        )}

        {/* Quick status row (always visible) */}
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <button
            onClick={() => setHideTags((h) => !h)}
            className="flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {hideTags ? <EyeOff size={14} /> : <Eye size={14} />}
            {hideTags ? "Tags hidden" : "Tags shown"}
          </button>
          <span className="ml-auto">
            {eventCount} lines · {editedCount} edited
          </span>
        </div>

        {/* Hidden native inputs */}
        <input
          ref={assInputRef}
          type="file"
          accept=".ass,.ssa,text/plain"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleAssFile(f);
            e.target.value = "";
          }}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/x-matroska,video/*,.mkv,.mp4"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleVideoFile(f);
            e.target.value = "";
          }}
        />
      </header>

      {/* ===== Scrolling editor ===== */}
      <main className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {!doc && (
          <div className="text-center text-slate-500 mt-16 px-6">
            <FileText size={40} className="mx-auto mb-3 opacity-40" />
            <p className="mb-4">No subtitles loaded.</p>
            <button
              onClick={() => assInputRef.current?.click()}
              className="px-4 py-2 rounded bg-purple-600 hover:bg-purple-500 text-white text-sm"
            >
              Load an .ass file
            </button>
          </div>
        )}

        {doc?.events.map((ev, i) => (
          <SubtitleCard
            key={ev.id}
            event={ev}
            index={i}
            active={activeIndex === i}
            hideTags={hideTags}
            onFocus={handleFocus}
            onChangeText={handleChangeText}
            onSeek={handleSeekButton}
          />
        ))}

        {doc && doc.events.length === 0 && (
          <p className="text-center text-slate-500 mt-10">
            No dialogue events found in this file.
          </p>
        )}
      </main>
    </div>
  );
}
