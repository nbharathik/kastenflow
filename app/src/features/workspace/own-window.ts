// A page in a window of its own, for a second screen: one page, whiteboard or
// deck without the sidebar and the tabs (shell/PageWindow.tsx). Each window is
// the app over the same core, so what is read and saved is one thing; this is
// how a window is opened and how the windows tell each other what they saved.
// In the desktop app that goes through the core (src-tauri/src/page_window.rs),
// in the browser preview through a channel of the browser's.

import { invoke } from "@tauri-apps/api/core";

import { inTauri } from "../../lib/api";
import { listenHere } from "../../lib/listen-here";
import { isDraft } from "./drafts";
import { openKind } from "./open-kind";
import type { Place } from "./tabs";

const PARAM = "window";
const CHANNEL = "kasten-windows";

/** The files that can have a window. */
export const hasOwnWindow = (path: string | undefined): path is string => path !== undefined && !isDraft(path) && /\.(md|canvas|deck)$/.test(path);

/** What this window shows when it is a page's own; null in the app's main window. */
export function ownPlace(search: string = location.search): Place | null {
  const path = new URLSearchParams(search).get(PARAM) ?? undefined;
  return hasOwnWindow(path) ? { view: openKind(path), path } : null;
}

/** Whether this window is a page's own: read once, as it cannot change. */
export const inOwnWindow = ownPlace() !== null;

/** Opens the file at `path` in a window of its own, or brings the one it has forward. */
export async function openInOwnWindow(path: string): Promise<void> {
  const { useWorkspace } = await import("./store");
  try {
    // What waits in the page here is saved first, so the other window opens on it.
    const { flushPath } = await import("./page/open-page");
    await flushPath(path);
    if (inTauri()) return await invoke("open_page_window", { path });
    const here = new URLSearchParams(location.search);
    here.set(PARAM, path);
    if (!window.open(`${location.pathname}?${here.toString()}`, `kasten-${path}`, "popup,width=900,height=780")) throw new Error("The window could not be opened. Allow this page to open a window and try again.");
  } catch (err) {
    useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
  }
}

let channel: BroadcastChannel | null | undefined;
const line = (): BroadcastChannel | null => (channel ??= typeof BroadcastChannel === "undefined" || import.meta.env.MODE === "test" ? null : new BroadcastChannel(CHANNEL));

/** What a window says it did: the files it saved, and those that are somewhere else now, each with where it was. */
interface Told {
  paths: string[];
  moves: [string, string][];
}

/** Tells the other windows that these files were saved here; with none named, that any may have changed. `moves` are those that were
 * renamed or moved, so that a page open there goes on in the same file. */
export function tellOtherWindows(paths: readonly string[], moves: ReadonlyMap<string, string> = new Map()): void {
  const told: Told = { paths: [...paths], moves: [...moves].filter(([from, to]) => from !== to && !isDraft(from)) };
  // The files are saved whether or not this arrives; a window with older text is told so when it saves.
  if (inTauri()) void invoke("tell_windows", { ...told }).catch(() => {});
  else line()?.postMessage(told);
}

/** How long a file counts as just saved by another window, in milliseconds. */
const JUST = 10_000;
const savedAt = new Map<string, number>();

/** Hears which files the other windows saved and moved; none named means that any may have changed. */
export function hearOtherWindows(heard: (paths: string[], moves: ReadonlyMap<string, string>) => void): () => void {
  const take = ({ paths, moves }: Told): void => {
    for (const path of paths) savedAt.set(path, Date.now());
    heard(paths, new Map(moves));
  };
  if (inTauri()) {
    const listening = listenHere<Told>("kasten://window-saved", (event) => take(event.payload));
    return () => void listening.then((stop) => stop(), () => {});
  }
  const from = line();
  if (!from) return () => {};
  const message = (event: MessageEvent<Told>): void => take(event.data);
  from.addEventListener("message", message);
  return () => from.removeEventListener("message", message);
}

/** Where a change that this window did not make came from, in words. */
export const whereChanged = (path: string): string => (Date.now() - (savedAt.get(path) ?? 0) < JUST ? "in its other window" : "outside KastenFlow");

const FILE = /\.[a-z]+$/i;

/** The files a call that saved was about, as far as it says: what it was given and what it answered. Empty when it does not say. */
export function pathsOf(args: readonly unknown[], answer: unknown): string[] {
  const found = new Set<string>();
  const take = (value: unknown): void => {
    if (typeof value === "string" && FILE.test(value) && !value.includes("\n") && !isDraft(value)) found.add(value);
  };
  take(args[0]);
  take(answer);
  if (typeof answer === "object" && answer !== null) {
    const { path, meta, note, deck, moves, page, relinked, trashed } = answer as { path?: unknown; meta?: { path?: unknown }; note?: { meta?: { path?: unknown } }; deck?: { path?: unknown }; moves?: unknown; page?: { path?: unknown }; relinked?: unknown; trashed?: unknown };
    for (const one of [path, meta?.path, note?.meta?.path, deck?.path, page?.path]) take(one);
    if (Array.isArray(relinked)) relinked.forEach(take);
    // Pages merged into another are gone from where they were.
    if (Array.isArray(trashed) && Array.isArray(args[1])) args[1].forEach(take);
    if (Array.isArray(moves)) for (const pair of moves) if (Array.isArray(pair)) pair.forEach(take);
  }
  return [...found];
}
