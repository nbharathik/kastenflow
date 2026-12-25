// When the person last had something of each project in front of them, kept on
// this computer for each vault. A project never looked at counts from the
// day this began to be kept, so that nothing older is told as news.

import { useWorkspace } from "../../../workspace/store";
import { folderOf } from "./item";
import { keepHere, keptHere } from "./kept-by-vault";

const KEY = "kasten.looked";
const MOST = 300;

interface Looked {
  began: number;
  /** By folder. */
  at: Record<string, number>;
}

function kept(): Looked | null {
  const value = keptHere(KEY) as Partial<Looked> | null | undefined;
  if (typeof value !== "object" || value === null || typeof value.began !== "number" || typeof value.at !== "object" || value.at === null) return null;
  return { began: value.began, at: Object.fromEntries(Object.entries(value.at).filter(([, at]) => typeof at === "number")) };
}

function begun(): Looked {
  const had = kept();
  if (had) return had;
  const fresh = { began: Date.now(), at: {} };
  keepHere(KEY, fresh);
  return fresh;
}

/** The person has the project in front of them, or just left it. */
export function look(folder: string, now = Date.now()): void {
  const { began, at } = begun();
  const rest = Object.entries(at).filter(([name]) => name !== folder);
  keepHere(KEY, { began, at: Object.fromEntries([...rest.slice(-(MOST - 1)), [folder, now]]) });
}

/** When each project was last looked at. */
export function lookedAt(): (folder: string) => number {
  const { began, at } = begun();
  return (folder) => at[folder] ?? began;
}

/** Notes each project as it comes to the front and as it leaves it; returns how to stop. */
export function watchLooks(): () => void {
  const here = () => folderOf(useWorkspace.getState().place.path ?? "");
  let front = here();
  if (front) look(front);
  return useWorkspace.subscribe((now, before) => {
    // Another vault has projects of its own, perhaps by the same names.
    if (now.client !== before.client) front = null;
    if (now.place === before.place && now.client === before.client) return;
    const next = here();
    if (next === front) return;
    if (front) look(front);
    if (next) look(next);
    front = next;
  });
}
