// What is hidden from AI, for every mark and menu in the window. Read once
// when the first mark is drawn, and again after the vault changed: a list of
// a thousand rows asks this store, never the vault.

import { useEffect } from "react";
import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { useRevision } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { noteAt, treeOf } from "../workspace/tree";
import { folderHidden, placesOf, type Choices, type Decided, type Pages } from "./resolve";

interface HiddenState {
  choices: Choices;
  /** The choices that hold for folders and single files. */
  places: ReadonlyMap<string, Decided>;
  /** Every page and file that is hidden. */
  paths: ReadonlySet<string>;
}

const NOTHING: HiddenState = { choices: {}, places: new Map(), paths: new Set() };

export const useHiddenStore = create<HiddenState>()(() => NOTHING);

/** A change to the vault is seldom one of these, and typing makes many: they are taken together. */
const SETTLE_MS = 500;

let latest = 0;
let reading: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Reads what is hidden now. Settles once the newest reading is in, also when that is a later one. */
export function loadHidden(): Promise<void> {
  clearTimeout(timer);
  return (reading = read());
}

async function read(): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  const mine = ++latest;
  try {
    const { choices, paths } = await client.hiddenFromAi();
    if (mine !== latest) return await reading;
    const was = useHiddenStore.getState();
    // The same as before draws nothing again.
    if (paths.length === was.paths.size && paths.every((path) => was.paths.has(path)) && sameChoices(choices, was.choices)) return;
    useHiddenStore.setState({ choices, places: placesOf(choices), paths: new Set(paths) });
  } catch {
    // The marks stay as they were; the next change to the vault asks again.
  }
}

function sameChoices(a: Choices, b: Choices): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

let watching = false;

/** Reads it for the first time, and follows the vault from then on. */
export function watchHidden(): void {
  if (watching) return;
  watching = true;
  void loadHidden();
  useRevision.subscribe(({ revision }, before) => {
    if (revision.all === before.revision.all && revision.epoch === before.revision.epoch) return;
    clearTimeout(timer);
    timer = setTimeout(() => void loadHidden(), SETTLE_MS);
  });
  useWorkspace.subscribe(({ client }, before) => {
    if (client === before.client) return;
    // Another vault: nothing of the old one may be said about it.
    latest++;
    useHiddenStore.setState(NOTHING);
    void loadHidden();
  });
}

/** Whether the page or file at `path` is hidden from AI. `folder`: it is a folder. */
export function useHiddenFromAi(path: string | null | undefined, folder = false): boolean {
  useEffect(watchHidden, []);
  return useHiddenStore((s) => (path ? (folder ? folderHidden(path, s.places) : s.paths.has(path)) : false));
}

/** The window's notes, for `resolve.ts`. */
export function pagesOf(notes: readonly NoteMeta[]): Pages {
  return { at: (path) => noteAt(notes, path), byId: (id) => treeOf(notes).byId.get(id) };
}
