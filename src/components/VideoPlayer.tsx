import { forwardRef, useEffect, useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  FileVideo,
  Upload,
} from "lucide-react";
import type { RefObject } from "react";
import { secondsToShort } from "../lib/ass";
import type { AssEvent } from "../lib/ass";
import { SubtitleOverlay } from "./SubtitleOverlay";

interface VideoPlayerProps {
  src: string | null;
  loop: boolean;
  onToggleLoop: () => void;
  onPickVideo: () => void;
  events: AssEvent[];
}

/**
 * Sticky video player. Uses a forwarded ref so the parent can drive
 * currentTime/play/pause for subtitle synchronization. Kept compact
 * (vertical aspect, capped height) to leave room for the editor list.
 */
export const VideoPlayer = forwardRef<HTMLVideoElement, VideoPlayerProps>(
  function VideoPlayer({ src, loop, onToggleLoop, onPickVideo, events }, ref) {
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);

    // Keep local UI state in sync with the underlying element.
    useEffect(() => {
      const el = (ref as React.RefObject<HTMLVideoElement>)?.current;
      if (!el) return;
      const onPlay = () => setPlaying(true);
      const onPause = () => setPlaying(false);
      const onTime = () => setTime(el.currentTime);
      const onMeta = () => setDuration(el.duration || 0);
      el.addEventListener("play", onPlay);
      el.addEventListener("pause", onPause);
      el.addEventListener("timeupdate", onTime);
      el.addEventListener("loadedmetadata", onMeta);
      return () => {
        el.removeEventListener("play", onPlay);
        el.removeEventListener("pause", onPause);
        el.removeEventListener("timeupdate", onTime);
        el.removeEventListener("loadedmetadata", onMeta);
      };
    }, [ref, src]);

    const el = () => (ref as React.RefObject<HTMLVideoElement>)?.current;

    const togglePlay = () => {
      const v = el();
      if (!v) return;
      if (v.paused) void v.play();
      else v.pause();
    };
    const seekBy = (delta: number) => {
      const v = el();
      if (!v) return;
      v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
    };

    return (
      <div className="rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-200/40 dark:bg-black/40">
        {!src ? (
          /* Prominent empty state — first thing the user sees, no hunting. */
          <button
            onClick={onPickVideo}
            className="w-full aspect-[9/16] max-h-[40vh] flex flex-col items-center justify-center gap-4 px-6 text-center border-2 border-dashed border-slate-400 dark:border-slate-600 rounded-lg bg-slate-100/60 hover:bg-slate-200 dark:bg-slate-800/40 dark:hover:bg-slate-800/70 hover:border-purple-500 transition-colors"
          >
            <FileVideo size={48} className="text-purple-500 dark:text-purple-400" />
            <span className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium text-base">
              <Upload size={20} /> Select Local Video
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Plays locally — nothing is uploaded.
            </span>
          </button>
        ) : (
          <div className="relative w-full bg-black flex items-center justify-center max-h-[40vh] aspect-[9/16]">
            <video
              ref={ref}
              src={src}
              playsInline
              controls
              controlsList="nodownload"
              className="w-full h-full object-contain"
            />
            <SubtitleOverlay
              videoRef={ref as RefObject<HTMLVideoElement | null>}
              events={events}
            />
          </div>
        )}

        {/* Transport controls — only meaningful with a loaded video */}
        {src && (
        <div className="flex items-center gap-1 px-2 py-2 text-slate-700 dark:text-slate-200">
          <button
            onClick={() => seekBy(-5)}
            className="p-2 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
            aria-label="Back 5 seconds"
          >
            <SkipBack size={18} />
          </button>
          <button
            onClick={togglePlay}
            className="p-2 rounded bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button
            onClick={() => seekBy(5)}
            className="p-2 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
            aria-label="Forward 5 seconds"
          >
            <SkipForward size={18} />
          </button>

          <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 ml-1">
            {secondsToShort(time)} / {secondsToShort(duration)}
          </span>

          <button
            onClick={onToggleLoop}
            className={`ml-auto p-2 rounded ${
              loop
                ? "bg-purple-600 text-white"
                : "hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
            }`}
            aria-label="Loop current line"
            title="Loop the focused subtitle line"
          >
            <Repeat size={18} />
          </button>
        </div>
        )}
      </div>
    );
  }
);
