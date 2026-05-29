import localforage from "localforage";
import type { AssDoc } from "./ass";

localforage.config({
  name: "mobile-ass-editor",
  storeName: "documents",
  description: "Auto-saved .ass editing sessions",
});

const DOC_KEY = "current-doc";
const META_KEY = "current-meta";

export interface PersistedMeta {
  fileName: string;
  hideTags: boolean;
  videoFileName?: string;
  theme?: "light" | "dark";
  /** Seconds to stop early before each line's end during playback/loop. */
  endOffset?: number;
  /** Set once the legacy 0.2 default has been migrated to 0.1 (see App). */
  offsetDefaultBumped?: boolean;
}

/** Non-blocking save of the entire parsed ASS state. */
export async function saveDoc(doc: AssDoc): Promise<void> {
  await localforage.setItem(DOC_KEY, doc);
}

export async function loadDoc(): Promise<AssDoc | null> {
  return (await localforage.getItem<AssDoc>(DOC_KEY)) ?? null;
}

export async function saveMeta(meta: PersistedMeta): Promise<void> {
  await localforage.setItem(META_KEY, meta);
}

export async function loadMeta(): Promise<PersistedMeta | null> {
  return (await localforage.getItem<PersistedMeta>(META_KEY)) ?? null;
}

export async function clearAll(): Promise<void> {
  await localforage.removeItem(DOC_KEY);
  await localforage.removeItem(META_KEY);
}
