import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { AssEvent } from "../lib/ass";
import { stripTags } from "../lib/ass";

interface SubtitleOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  events: AssEvent[];
}

/** Convert a raw ASS Text field into clean display text for the canvas. */
function toDisplayText(raw: string): string {
  return stripTags(raw)
    .replace(/\\N/g, "\n") // hard line break
    .replace(/\\n/g, "\n") // soft line break (treated the same here)
    .replace(/\\h/g, " ") // hard space
    .trim();
}

/**
 * Greedy word-wrap that also handles CJK text (which has no spaces): words
 * that fit are kept whole; a word wider than maxWidth is broken per-character,
 * so Chinese/Japanese lines wrap naturally.
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let cur = "";
  const flush = () => {
    if (cur.length) {
      lines.push(cur);
      cur = "";
    }
  };

  for (const word of text.split(" ")) {
    const candidate = cur ? cur + " " + word : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      cur = candidate;
      continue;
    }
    flush();
    if (ctx.measureText(word).width <= maxWidth) {
      cur = word;
    } else {
      // Break a single over-long run character by character (covers CJK).
      let chunk = "";
      for (const ch of word) {
        const next = chunk + ch;
        if (chunk && ctx.measureText(next).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      cur = chunk;
    }
  }
  flush();
  return lines;
}

/**
 * Real-time subtitle preview drawn on a <canvas> layered over the video.
 * v1: plain text, bottom-centered, showing the EDITED text so proofreading
 * changes appear live as the video plays.
 */
export function SubtitleOverlay({ videoRef, events }: SubtitleOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Keep latest events in a ref so the rAF loop reads current data without
  // re-subscribing on every keystroke.
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const v = videoRef.current;
      const c = canvasRef.current;
      if (!v || !c) return;

      const cssW = c.clientWidth;
      const cssH = c.clientHeight;
      if (cssW === 0 || cssH === 0) return;

      // Match the backing store to the displayed size for crisp text.
      const dpr = window.devicePixelRatio || 1;
      const wantW = Math.round(cssW * dpr);
      const wantH = Math.round(cssH * dpr);
      if (c.width !== wantW || c.height !== wantH) {
        c.width = wantW;
        c.height = wantH;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Collect every dialogue line active at the current playback time.
      const t = v.currentTime;
      const active: string[] = [];
      for (const e of eventsRef.current) {
        if (e.kind.toLowerCase() === "comment") continue;
        if (t >= e.startSec && t < e.endSec) {
          const d = toDisplayText(e.text);
          if (d) active.push(d);
        }
      }
      if (active.length === 0) return;

      const fontSize = Math.max(14, Math.round(cssH * 0.07));
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";

      const maxWidth = cssW * 0.92;
      const lines: string[] = [];
      for (const block of active) {
        for (const sub of block.split("\n")) {
          for (const l of wrapText(ctx, sub, maxWidth)) lines.push(l);
        }
      }
      if (lines.length === 0) return;

      const lineHeight = fontSize * 1.25;
      const bottomMargin = cssH * 0.1;
      const x = cssW / 2;
      let y = cssH - bottomMargin - (lines.length - 1) * lineHeight;

      ctx.lineWidth = Math.max(2, fontSize * 0.14);
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.fillStyle = "#ffffff";
      for (const line of lines) {
        ctx.strokeText(line, x, y);
        ctx.fillText(line, x, y);
        y += lineHeight;
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [videoRef]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
}
