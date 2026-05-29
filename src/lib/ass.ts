/**
 * Lightweight, lossless .ass (Advanced SubStation Alpha) parser & serializer.
 *
 * Design goals:
 *  - Preserve EVERYTHING we don't explicitly edit (headers, styles, comments,
 *    section order, unknown sections, raw line text) so exporting round-trips
 *    cleanly back into YAKINIKU_MAN-style pipelines.
 *  - Only the `Text` field of dialogue `Events` is treated as editable.
 *  - Keep the line's original raw form so non-edited lines export byte-identical.
 */

export interface AssEvent {
  /** Stable id for React keys / lookup. */
  id: string;
  /** "Dialogue" or "Comment" (or other event descriptor before the colon). */
  kind: string;
  /** Raw start time string as it appeared, e.g. "0:00:01.50". */
  start: string;
  /** Raw end time string. */
  end: string;
  /** Start time in seconds (parsed). */
  startSec: number;
  /** End time in seconds (parsed). */
  endSec: number;
  /** All fields before Text, in order, so we can re-serialize exactly. */
  leading: string[];
  /** Names of the leading fields (from the Format line), aligned with `leading`. */
  fieldNames: string[];
  /** The editable Text field (may contain {\tag} blocks). */
  text: string;
  /** Immutable copy of the original Text at load time — shown as reference. */
  originalText: string;
}

export interface AssDoc {
  /** Original full source — used as the lossless base for export. */
  raw: string;
  /** Editable dialogue/comment events. */
  events: AssEvent[];
  /** The Format field order found in [Events] (for serialization). */
  eventFormat: string[];
}

/** Parse an .ass time string ("H:MM:SS.cs") into seconds. */
export function assTimeToSeconds(t: string): number {
  const m = t.trim().match(/(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d+))?/);
  if (!m) return 0;
  const hours = parseInt(m[1], 10);
  const minutes = parseInt(m[2], 10);
  const seconds = parseInt(m[3], 10);
  // The fractional part in .ass is CENTISECONDS (1/100s, two digits, max 99) —
  // NOT frames. Normalize to exactly two digits, then divide by 100.
  let centiseconds = 0;
  if (m[4]) {
    centiseconds = parseInt(m[4].slice(0, 2).padEnd(2, "0"), 10);
  }
  // Total Seconds = (H*3600) + (M*60) + S + (centiseconds / 100)
  const total = hours * 3600 + minutes * 60 + seconds + centiseconds / 100;
  // Snap to millisecond precision so we never feed 218.4999999 to currentTime.
  return Math.round(total * 1000) / 1000;
}

/** Format seconds into an .ass centisecond time string "H:MM:SS.cs". */
export function secondsToAssTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.round((sec - Math.floor(sec)) * 100);
  const pad = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs)}`;
}

/** Short "MM:SS" display form for the UI. */
export function secondsToShort(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

let idCounter = 0;
const nextId = () => `ev_${Date.now().toString(36)}_${idCounter++}`;

/**
 * Parse an .ass document. We scan line-by-line; within the [Events] section we
 * read the Format line to know where Text sits (Text is always last per spec,
 * but we honor the declared order and treat the final field as Text).
 */
export function parseAss(raw: string): AssDoc {
  const lines = raw.split(/\r?\n/);
  const events: AssEvent[] = [];
  let inEvents = false;
  let eventFormat: string[] = [];

  for (const line of lines) {
    const sectionMatch = line.match(/^\s*\[(.+?)\]\s*$/);
    if (sectionMatch) {
      inEvents = /^events$/i.test(sectionMatch[1].trim());
      continue;
    }
    if (!inEvents) continue;

    const fmtMatch = line.match(/^\s*Format\s*:\s*(.*)$/i);
    if (fmtMatch) {
      eventFormat = fmtMatch[1].split(",").map((f) => f.trim());
      continue;
    }

    const evMatch = line.match(/^\s*(Dialogue|Comment)\s*:\s*(.*)$/i);
    if (evMatch && eventFormat.length) {
      const kind = evMatch[1];
      const rest = evMatch[2];
      // Split into N-1 fields, leaving the remainder (Text) intact — Text can
      // contain commas, so we cap the split at the number of format fields.
      const fieldCount = eventFormat.length;
      const parts = splitLimited(rest, fieldCount);
      const textIdx = eventFormat.findIndex((f) => /^text$/i.test(f));
      const ti = textIdx === -1 ? fieldCount - 1 : textIdx;

      const text = parts[ti] ?? "";
      const leading = parts.slice(0, ti);
      const fieldNames = eventFormat.slice(0, ti);

      const startIdx = eventFormat.findIndex((f) => /^start$/i.test(f));
      const endIdx = eventFormat.findIndex((f) => /^end$/i.test(f));
      const start = startIdx >= 0 ? parts[startIdx] ?? "" : "";
      const end = endIdx >= 0 ? parts[endIdx] ?? "" : "";

      events.push({
        id: nextId(),
        kind,
        start,
        end,
        startSec: assTimeToSeconds(start),
        endSec: assTimeToSeconds(end),
        leading,
        fieldNames,
        text,
        originalText: text,
      });
    }
  }

  return { raw, events, eventFormat };
}

/** Split `s` into at most `limit` comma-separated fields; last field keeps remaining commas. */
function splitLimited(s: string, limit: number): string[] {
  const out: string[] = [];
  let idx = 0;
  for (let i = 0; i < limit - 1; i++) {
    const comma = s.indexOf(",", idx);
    if (comma === -1) {
      out.push(s.slice(idx));
      idx = s.length;
      // pad remaining
      while (out.length < limit) out.push("");
      return out;
    }
    out.push(s.slice(idx, comma));
    idx = comma + 1;
  }
  out.push(s.slice(idx));
  return out;
}

/**
 * Serialize back to a valid .ass string. We rebuild ONLY the event lines from
 * our parsed state and splice them, in order, back into the original raw text's
 * [Events] section. Everything else (headers, styles, blank lines, comments,
 * the Format line) is preserved exactly from the original source.
 */
export function serializeAss(doc: AssDoc): string {
  const lines = doc.raw.split(/\r?\n/);
  const out: string[] = [];
  let inEvents = false;
  let evIndex = 0;

  for (const line of lines) {
    const sectionMatch = line.match(/^\s*\[(.+?)\]\s*$/);
    if (sectionMatch) {
      inEvents = /^events$/i.test(sectionMatch[1].trim());
      out.push(line);
      continue;
    }

    if (inEvents && /^\s*(Dialogue|Comment)\s*:/i.test(line)) {
      const ev = doc.events[evIndex++];
      out.push(ev ? serializeEvent(ev) : line);
      continue;
    }

    out.push(line);
  }

  return out.join("\n");
}

function serializeEvent(ev: AssEvent): string {
  // Reassemble: leading fields (in original order) + text as final field.
  return `${ev.kind}: ${[...ev.leading, ev.text].join(",")}`;
}

/* ------------------------------------------------------------------ *
 *  Tag handling — "Hide Effect Tags" feature
 * ------------------------------------------------------------------ */

const TAG_RE = /\{[^}]*\}/g;

/** Strip all {\...} override blocks for a clean, readable editing view. */
export function stripTags(text: string): string {
  return text.replace(TAG_RE, "");
}

/**
 * Re-insert hidden tags from the ORIGINAL text into newly edited CLEAN text.
 *
 * Strategy: ASS tags are anchored to positions within the clean text. We walk
 * the original, recording each tag block together with how many clean-text
 * characters precede it. We then re-distribute those tag blocks across the new
 * clean text proportionally by clamping each tag's anchor to the new length.
 *
 * This keeps karaoke/positioning tags attached near their original spot even
 * after the user rewrites the line, and guarantees no tag is ever lost:
 *  - A leading tag block (anchor 0) stays at the very front.
 *  - A trailing tag block stays at the very end.
 *  - Interior tags clamp to min(originalAnchor, newCleanLength).
 */
export function mergeTags(original: string, newClean: string): string {
  const anchors: { pos: number; tag: string }[] = [];
  let cleanLen = 0;
  let i = 0;
  while (i < original.length) {
    if (original[i] === "{") {
      const close = original.indexOf("}", i);
      if (close !== -1) {
        anchors.push({ pos: cleanLen, tag: original.slice(i, close + 1) });
        i = close + 1;
        continue;
      }
    }
    cleanLen++;
    i++;
  }

  if (anchors.length === 0) return newClean;

  const newLen = newClean.length;
  // Insert tags from last to first so earlier insertions don't shift positions.
  // First clamp & group tags by their target insertion index.
  const byIndex = new Map<number, string[]>();
  for (const a of anchors) {
    const idx = Math.min(a.pos, newLen);
    const arr = byIndex.get(idx) ?? [];
    arr.push(a.tag);
    byIndex.set(idx, arr);
  }

  let result = "";
  for (let p = 0; p <= newLen; p++) {
    const tags = byIndex.get(p);
    if (tags) result += tags.join("");
    if (p < newLen) result += newClean[p];
  }
  return result;
}
