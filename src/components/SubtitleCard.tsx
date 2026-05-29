import { memo } from "react";
import { Play } from "lucide-react";
import type { AssEvent } from "../lib/ass";
import { stripTags } from "../lib/ass";

interface SubtitleCardProps {
  event: AssEvent;
  index: number;
  active: boolean;
  hideTags: boolean;
  onFocus: (index: number) => void;
  onChangeText: (index: number, cleanValue: string) => void;
  onSeek: (index: number) => void;
}

/**
 * One editable subtitle event — intentionally minimal now that a global
 * real-time canvas preview sits over the video. Contains only:
 *   1. Header — timestamp + Play button
 *   2. Input  — editable translation textarea
 *
 * When `hideTags` is on, the textarea shows the tag-stripped text; edits are
 * merged back into the underlying state by the parent (see App.onChangeText).
 */
function SubtitleCardImpl({
  event,
  index,
  active,
  hideTags,
  onFocus,
  onChangeText,
  onSeek,
}: SubtitleCardProps) {
  const displayValue = hideTags ? stripTags(event.text) : event.text;

  return (
    <div
      className={`rounded-md border px-2 py-1.5 transition-colors ${
        active
          ? "border-purple-500 bg-purple-500/10"
          : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800/50"
      }`}
    >
      {/* Header: timestamp + Play */}
      <div className="flex items-center gap-2 mb-1">
        <button
          onClick={() => onSeek(index)}
          className="shrink-0 p-1 rounded bg-slate-200 text-slate-700 hover:bg-purple-600 hover:text-white dark:bg-slate-700 dark:text-slate-200"
          aria-label="Play this line"
        >
          <Play size={13} />
        </button>
        <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300 font-mono break-all">
          {event.start}{" "}
          <span className="text-slate-400 dark:text-slate-500">--&gt;</span>{" "}
          {event.end}
        </span>
        <span className="text-[10px] text-slate-400 dark:text-slate-500 ml-auto shrink-0">
          #{index + 1}
        </span>
      </div>

      {/* Input: editable translation */}
      <textarea
        value={displayValue}
        onFocus={() => onFocus(index)}
        onChange={(e) => onChangeText(index, e.target.value)}
        rows={1}
        placeholder="Translation…"
        className="w-full resize-y rounded bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 dark:bg-slate-900 dark:border-slate-600 dark:text-slate-100 dark:placeholder-slate-600 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none px-2.5 py-1.5 text-base leading-snug"
      />
    </div>
  );
}

export const SubtitleCard = memo(SubtitleCardImpl);
