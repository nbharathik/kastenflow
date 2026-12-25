// What the box that asks for an animation is working on. It lives outside the dialog: closing that loses nothing, a program still being
// written is finished, and opening it again shows the last result. A session ends when its result is kept.

import { readAnimation } from "@kasten-slides/animation";
import { create } from "zustand";

import type { AnimationDoc } from "../../../lib/vault/animation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { askForAnimation, type AskRequest, useAnimationDialog } from "../open";
import { type Doing, isStopped, type Made, NoModel, type Program, writeProgram } from "./writer";

/** One state of the animation. The file as it was opened has no `result`: nothing was asked for yet. */
export type Version = Program & { still: string | null; result: Made["result"] | null };

export interface Asking {
  client: VaultClient | null;
  /** The file to change, for `from`. */
  doc: AnimationDoc | null;
  versions: Version[];
  /** The version shown; -1 before there is one. */
  at: number;
  doing: Doing | null;
  error: string | null;
  /** There is no model to ask. */
  setup: boolean;
  /** The words of the last try, which come back to the box when it failed. */
  words: string;
}

const EMPTY: Asking = { client: null, doc: null, versions: [], at: -1, doing: null, error: null, setup: false, words: "" };
export const useAsking = create<{ by: Record<string, Asking> }>(() => ({ by: {} }));

/** All new ones share a session, as each file to change has its own. */
export const keyOf = (request: Pick<AskRequest, "from">): string => request.from ?? "";
export const askingOf = (key: string): Asking => useAsking.getState().by[key] ?? EMPTY;
const put = (key: string, change: Partial<Asking>) => useAsking.setState(({ by }) => ({ by: { ...by, [key]: { ...(by[key] ?? EMPTY), ...change } } }));

const stops = new Map<string, AbortController>();
/** Requests whose words were taken up: a dialog drawn twice asks once. */
const taken = new WeakSet<AskRequest>();
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Ends a session and forgets what it made. */
export function forget(key: string): void {
  stops.get(key)?.abort();
  stops.delete(key);
  useAsking.setState(({ by }) => ({ by: Object.fromEntries(Object.entries(by).filter(([k]) => k !== key)) }));
}

/** Shows a program that is there already, to go on from it. */
export function goOnFrom(made: Made): void {
  const key = keyOf({});
  const now = askingOf(key);
  stops.get(key)?.abort();
  stops.delete(key);
  const versions = [...now.versions, made];
  put(key, { client: useWorkspace.getState().client, versions, at: versions.length - 1, doing: null, error: null });
}

/** Opens the session of a request: reads the file it changes, and begins at once when it brings its words. */
export async function begin(request: AskRequest): Promise<void> {
  const key = keyOf(request);
  const { client } = useWorkspace.getState();
  if (!client) return;
  // What was made for another vault is not this one's.
  if (askingOf(key).client !== client) forget(key);
  put(key, { client });
  if (request.from && askingOf(key).versions.length < 2 && !askingOf(key).doing) {
    try {
      const doc = await client.animation(request.from);
      const { settings, code, still } = readAnimation(doc.text);
      put(key, { doc, versions: [{ settings, code, still, result: null }], at: 0, error: null });
    } catch (err) {
      return put(key, { error: `This animation cannot be opened. ${message(err)}` });
    }
  }
  if (!request.words?.trim() || taken.has(request)) return;
  taken.add(request);
  await make(request, request.words, Boolean(request.from));
}

const isShown = (key: string): boolean => {
  const { dialog } = useAnimationDialog.getState();
  return dialog?.kind === "ask" && keyOf(dialog) === key;
};

/** Makes a new animation, or with `change` changes the one shown. */
export async function make(request: AskRequest, asked: string, change: boolean): Promise<void> {
  const key = keyOf(request);
  const words = asked.trim();
  if (!words) return;
  stops.get(key)?.abort();
  const stop = new AbortController();
  stops.set(key, stop);
  const before = askingOf(key);
  const current = change ? before.versions[before.at] : undefined;
  const mine = () => stops.get(key) === stop;
  // Going on from an earlier version leaves the later ones behind, as any editor's undo does. A new one leaves nothing behind.
  const kept = current ? before.versions.slice(0, before.at + 1) : before.versions;
  const best: { made?: Made } = {};
  const show = (made: Made, doing: Doing | null) => put(key, { versions: [...kept, made], at: kept.length, doing, error: null, words: "" });
  put(key, { doing: { doing: "writing", things: 0 }, error: null, setup: false, words });
  try {
    const made = await writeProgram({
      words,
      context: request.context,
      // A page that is not named is one the window does not know: "" says so.
      from: [...(request.context ? [request.page ?? ""] : []), ...(request.from ? [request.from] : [])],
      ...(current && { current }),
      signal: stop.signal,
      onRound: (doing) => mine() && put(key, { doing }),
      onBest: (next) => (best.made = next),
    });
    if (!mine()) return;
    show(made, null);
    if (!isShown(key)) useWorkspace.getState().toast("Your animation is ready", { label: "Look", run: () => askForAnimation({ ...request, words: undefined }) });
  } catch (err) {
    if (!mine()) return;
    // Stopped while it was put right: what there is by then is shown.
    if (isStopped(err) && best.made) show(best.made, null);
    else put(key, { doing: null, setup: err instanceof NoModel, error: isStopped(err) || err instanceof NoModel ? null : message(err) });
  } finally {
    if (mine()) stops.delete(key);
  }
}

export const stopMaking = (key: string): void => stops.get(key)?.abort();
/** One version back or on. */
export function step(key: string, by: 1 | -1): void {
  const { versions, at } = askingOf(key);
  put(key, { at: Math.max(0, Math.min(versions.length - 1, at + by)), error: null });
}

/** Writes the version shown into the file it was made from. Rejects when the file has changed since it was read. */
export async function saveChange(key: string): Promise<void> {
  const { client, doc, versions, at } = askingOf(key);
  const version = versions[at];
  if (!client || !doc || !version) return;
  const old = readAnimation(doc.text);
  const next = await client.editAnimation(doc.path, { code: version.code, settings: version.settings, ...(version.still !== null && { still: version.still }) }, doc.hash);
  const now = readAnimation(next.text).settings;
  // Keys the change brought are taken out again, the others get their old values back.
  const settings = Object.fromEntries(Object.keys({ ...now, ...old.settings }).map((name) => [name, old.settings[name] ?? null]));
  forget(key);
  useWorkspace.getState().toast(`Changed “${version.settings.title}”`, {
    label: "Undo",
    run: async () => client.editAnimation(doc.path, { code: old.code, still: old.still, settings }, next.hash),
    fits: async () => (await client.animation(doc.path)).hash === next.hash,
  });
}
