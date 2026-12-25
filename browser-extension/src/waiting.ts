// The clips on their way to Kasten. Each is kept in the browser before it is
// sent and goes only when Kasten has it, or when the person takes it out: an app
// that is closed, a browser that stops its extensions or a popup that goes away
// loses nothing. Every clip, and every word on how one went, has a key of its
// own, so two at once never write over each other.

import type { Built } from "./capture.js";
import type { StorageArea } from "./env.js";
import type { CaptureRequest } from "./model.js";

/** A clip kept in the browser. */
export interface Clip {
  id: string;
  /** When it was made, in milliseconds: the oldest goes first. */
  at: number;
  request: CaptureRequest;
  /** What did not go in, in words; empty when all of it did. */
  note: string;
  /** It is a selection or a picture: a page that is saved already does not have it by itself. */
  part?: boolean;
  /** Why it is still here, when it is for a reason of its own. */
  why?: string;
  /** It waits for the person: its page is saved already, or Kasten cannot keep it as it is. */
  held?: "saved" | "refused";
  /** Kasten took too long over it the last time. */
  slow?: boolean;
}

/** How a clip went, for the popup to say once. */
export interface Result {
  /** The clip's. */
  id: string;
  ok: boolean;
  text: string;
  at: number;
}

/** The most that is kept: Chrome gave an extension 5 MB until version 114, and the pairing needs room too. */
export const MOST_CLIPS = 20;
export const MOST_BYTES = 4_000_000;
export const FULL = `This browser keeps up to ${MOST_CLIPS} clips (4 MB) for KastenFlow, and there is no room for this one. Open KastenFlow, then send it again.`;

const CLIP = "clip:";
const RESULT = "said:";
/** The most results kept for a popup that is never opened. */
const MOST_RESULTS = 20;

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

/** What did not go in with `built`, in words. */
function noteOf(built: Built, whole: boolean): string {
  if (built.cut) return "The page was big, so only the start of its text went.";
  if (built.plain) return "The page was big, so only its plain text went.";
  return whole && built.kept === "link" ? "Only its link went: the page's text could not be read." : "";
}

/** `whole` says that the page itself was asked for, not only its link. */
export const makeClip = (built: Built, whole = false): Clip => ({ id: crypto.randomUUID(), at: Date.now(), request: built.request, note: noteOf(built, whole), part: built.kept === "selection" || built.kept === "picture" });

export const titleOf = (clip: Clip): string => clip.request.title?.trim() || clip.request.url;

/** A clip as it was kept, or null for anything else that is found there. */
function readClip(value: unknown): Clip | null {
  if (!value || typeof value !== "object") return null;
  const { id, at, request, note, part, why, held, slow } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof at !== "number" || !request || typeof request !== "object" || typeof (request as CaptureRequest).url !== "string") return null;
  return {
    id,
    at,
    request: request as CaptureRequest,
    note: typeof note === "string" ? note : "",
    part: part === true,
    ...(typeof why === "string" ? { why } : {}),
    ...(held === "saved" || held === "refused" ? { held } : {}),
    ...(slow === true ? { slow } : {}),
  };
}

const everything = (storage: StorageArea): Promise<Record<string, unknown>> => storage.all().catch(() => ({}));

/** The clips that wait, the oldest first. */
export async function waitingClips(storage: StorageArea): Promise<Clip[]> {
  const all = await everything(storage);
  const clips = Object.keys(all).flatMap((key) => (key.startsWith(CLIP) ? (readClip(all[key]) ?? []) : []));
  return clips.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/** Keeps `clip` until it is sent. False when there is no room for it. */
export async function keepClip(storage: StorageArea, clip: Clip): Promise<boolean> {
  const waiting = await waitingClips(storage);
  if (waiting.length >= MOST_CLIPS || waiting.reduce((sum, one) => sum + bytes(one), bytes(clip)) > MOST_BYTES) return false;
  // Two of the same millisecond, or one after the clock was set back, still go in the order they were made.
  const last = waiting.at(-1)?.at ?? -Infinity;
  try {
    await storage.set({ [CLIP + clip.id]: { ...clip, at: Math.max(clip.at, last + 1) } });
    return true;
  } catch {
    return false;
  }
}

/** Changes a clip that waits; one that was taken out meanwhile stays out. */
export async function changeClip(storage: StorageArea, id: string, change: (clip: Clip) => Clip): Promise<void> {
  const clip = readClip((await storage.get([CLIP + id]).catch(() => ({}) as Record<string, unknown>))[CLIP + id]);
  if (clip) await storage.set({ [CLIP + id]: change(clip) }).catch(() => {});
}

export const dropClip = (storage: StorageArea, id: string): Promise<void> => storage.remove([CLIP + id]).catch(() => {});

/** Keeps how the clip `id` went, for the next time the popup opens. */
export async function tell(storage: StorageArea, id: string, ok: boolean, text: string): Promise<void> {
  const result: Result = { id, ok, text, at: Date.now() };
  await storage.set({ [RESULT + id]: result }).catch(() => {});
  const old = (await results(storage)).slice(MOST_RESULTS);
  if (old.length > 0) await storage.remove(old.map(([key]) => key)).catch(() => {});
}

/** The results that are kept with their keys, the latest first. */
async function results(storage: StorageArea): Promise<[string, Result][]> {
  const all = await everything(storage);
  return Object.keys(all)
    .flatMap((key): [string, Result][] => {
      const value = all[key] as Partial<Result> | null | undefined;
      // "lastResult" is what an earlier version kept.
      if (!(key.startsWith(RESULT) || key === "lastResult") || typeof value?.text !== "string") return [];
      return [[key, { id: key.slice(RESULT.length), ok: value.ok === true, text: value.text, at: Number(value.at) || 0 }]];
    })
    .sort(([, a], [, b]) => b.at - a.at);
}

/** Takes the results out, to be said now, the latest first. Those of the clips in `but` are left. */
export async function takeResults(storage: StorageArea, but: ReadonlySet<string>): Promise<Result[]> {
  const found = (await results(storage)).filter(([, { id }]) => !but.has(id));
  if (found.length > 0) await storage.remove(found.map(([key]) => key)).catch(() => {});
  return found.map(([, result]) => result);
}

/** Takes out how the clip `id` went, in words; null when nothing is kept of it. */
export async function takeResult(storage: StorageArea, id: string): Promise<string | null> {
  const key = RESULT + id;
  const kept = (await storage.get([key]).catch(() => ({}) as Record<string, unknown>))[key] as Partial<Result> | undefined;
  if (kept) await storage.remove([key]).catch(() => {});
  return typeof kept?.text === "string" ? kept.text : null;
}
