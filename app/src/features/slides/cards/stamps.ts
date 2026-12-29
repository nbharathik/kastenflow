// What each picture file of the vault is now: its own sum, or its size and time. One list for all cards, asked for when a slide with a
// picture is first shown and again when a file in assets/ or the maths commands changed.

import { create } from "zustand";

import type { VaultClient } from "../../../lib/vault/types";
import { useRevision } from "../../workspace/revision";
import { useWorkspace } from "../../workspace/store";
import { onAssetFiles } from "../events";
import { MATHS, type Stamps } from "./picture-key";

export const useStamps = create<{ stamps: Stamps }>()(() => ({ stamps: null }));

let asked: VaultClient | null = null;
let reads = 0;
let watching = false;

async function read(client: VaultClient): Promise<void> {
  const mine = ++reads;
  const [assets, maths] = await Promise.all([client.assets(), client.mathMacros?.().catch(() => null)]);
  if (mine !== reads || client !== asked) return;
  const stamps = new Map(assets.map((asset) => [asset.path, asset.sha256 ?? `${asset.bytes} ${asset.added}`]));
  if (maths) stamps.set(MATHS, maths.hash);
  useStamps.setState({ stamps });
}

function again(): void {
  const { client } = useWorkspace.getState();
  // Without the list the slides are drawn as they are, and no picture of them is kept.
  if (client && client === asked) void read(client).catch(() => {});
}

function watch(): void {
  if (watching) return;
  watching = true;
  onAssetFiles(again);
  useRevision.subscribe((now, was) => now.revision.references !== was.revision.references && again());
  useWorkspace.subscribe((now, was) => {
    if (now.client === was.client) return;
    asked = null;
    useStamps.setState({ stamps: null });
  });
}

/** Asks for the list, once for each vault. */
export function needStamps(): void {
  const { client } = useWorkspace.getState();
  if (!client || client === asked) return;
  watch();
  asked = client;
  again();
}
