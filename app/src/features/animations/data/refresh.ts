// Newer numbers for an animation: each table that says where it was read is read there again, and the file is changed only where a number
// did. It happens when somebody asks for it and never by itself: a picture that was right yesterday does not change unseen.

import { type AnimationFile, type AnimationInput, readAnimation } from "@kasten-slides/animation/file";

import type { AnimationDoc } from "../../../lib/vault/animation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { drawStill, saveChange } from "../draw";
import { sameTable } from "./csv";
import { readSource, type SourceReader, sourceOf } from "./sources";

export interface Refreshed {
  doc: AnimationDoc;
  /** The names of the inputs with new values. */
  changed: string[];
  /** The names of those whose source is gone; they keep the value they had. */
  missing: string[];
  /** What was left out of a table that is too long, in sentences. */
  cut: string[];
}

interface Looked {
  inputs: AnimationInput[];
  changed: string[];
  missing: string[];
  cut: string[];
}

/** The inputs with what their sources hold now; `only` names those to look at. */
async function look(client: SourceReader, file: AnimationFile, only?: readonly string[]): Promise<Looked> {
  const inputs = file.settings.inputs ?? [];
  const out: Looked = { inputs: [], changed: [], missing: [], cut: [] };
  const asked = (input: AnimationInput) => (!only || only.includes(input.name) ? sourceOf(input) : null);
  const notes = inputs.some(asked) ? await client.list() : [];
  for (const input of inputs) {
    const source = asked(input);
    const now = source && (await readSource(client, source, input.value!, notes));
    if (source && !now) out.missing.push(input.name);
    const newer = now && !sameTable(now.value, input.value!);
    if (newer) out.changed.push(input.name);
    if (newer && now.cut) out.cut.push(now.cut);
    out.inputs.push(newer ? { ...input, value: now.value, from: now.from } : input);
  }
  return out;
}

/** The names of the inputs whose source holds other numbers now. Nothing is changed. */
export const staleInputs = async (client: SourceReader, file: AnimationFile): Promise<string[]> => (await look(client, file)).changed;

/**
 * Brings in what the sources of the animation at `path` hold now, all of them or those `only` names, and draws the still again, as one
 * change. The files of assets/ are read whenever the program runs, so for them only the still is new: they count as changed when it is.
 */
export async function refreshInputs(client: VaultClient, path: string, only?: readonly string[]): Promise<Refreshed> {
  const doc = await client.animation(path);
  const file = readAnimation(doc.text);
  const { inputs, changed, missing, cut } = await look(client, file, only);
  const files = (file.settings.inputs ?? []).filter((input) => input.asset !== undefined && (!only || only.includes(input.name)));
  const there = await Promise.all(files.map((input) => (input.kind === "picture" ? client.readAsset(input.asset!) : client.assetTable(input.asset!)).then(() => true, () => false)));
  const found = files.filter((_, i) => there[i]).map((input) => input.name);
  missing.push(...files.filter((_, i) => !there[i]).map((input) => input.name));
  if (changed.length > 0) return { doc: await saveChange(client, doc, { settings: { inputs } }), changed, missing, cut };
  if (found.length === 0) return { doc, changed, missing, cut };
  // One nobody here has seen reads the new files when somebody presses Play on it.
  if (!(await client.animationKnown(doc.codeHash))) return { doc, changed, missing, cut };
  const next = await drawStill(client, path);
  return { doc: next, changed: next.hash === doc.hash ? [] : found, missing, cut };
}
