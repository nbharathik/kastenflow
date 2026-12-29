// The desktop app's commands for pages that two computers changed, typed by
// `lib/vault/sync-types.ts`, and what the window does once one is settled.

import { invoke } from "@tauri-apps/api/core";

import type { ClashItem, ClashSide, ClashView, Settled, SyncCommands } from "../../lib/vault/sync-types";
import { boardFilesChanged } from "../boards/events";
import { diagramFilesChanged } from "../diagrams/store";
import { assetFilesChanged, deckFilesChanged } from "../slides/events";
import { flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";

const call = <K extends keyof SyncCommands>(name: K, args: SyncCommands[K]["args"]): Promise<SyncCommands[K]["result"]> => invoke<SyncCommands[K]["result"]>(name, args);

export const listClashes = (): Promise<ClashItem[]> => call("clashes", {});

/** Both versions as they are now, with what was typed a moment ago. */
export async function readClash(copy: string, path?: string): Promise<ClashView> {
  await flushPath(copy, ...(path ? [path] : []));
  return call("clash", { copy });
}

/** Writes the choice. Typing that waits in either file is saved first: the vault then says that the page changed, instead of writing over it. */
export async function settleClash({ copy, path, mineHash, theirsHash }: ClashView, choices: ClashSide[]): Promise<Settled> {
  await flushPath(path, copy);
  return call("settle_clash", { copy, mineHash, theirsHash, choices });
}

/** Has the lists and whatever is open on these files show them as they are now. */
export async function showAsTheyAre(paths: string[]): Promise<void> {
  for (const path of paths) reloadOpenPage(path);
  boardFilesChanged(paths);
  deckFilesChanged(paths);
  diagramFilesChanged(paths);
  assetFilesChanged(paths);
  await useWorkspace.getState().filesChanged(paths);
}

/** A failed command answers with a sentence, on its own or as `{ message }`. */
export function errorWords(err: unknown): string {
  if (typeof err === "string") return err;
  const message = typeof err === "object" && err !== null ? (err as { message?: unknown }).message : null;
  return typeof message === "string" && message ? message : "Something went wrong. Try again in a moment";
}
