// The browser preview's animations: pictures in assets/ with a program in them, kept in memory with the other pictures. Inside the
// app the core does this (engine/animations.rs).

import { type AnimationEdit, type AnimationFile, drawnFrom, editAnimation, EXTENSION, isAnimationPath, readAnimation, writeAnimation } from "@kasten-slides/animation/file";

import type { AnimationDoc, AnimationInfo, AnimationOps, NewAnimation } from "../../../lib/vault/animation-types";
import type { AssetUsage, NoteFile, Trashed } from "../../../lib/vault/types";
import { MemoryPictures } from "./memory-pictures";
import { sha256Hex } from "./sha256";
import { contentHash } from "./vault-text";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const titleOf = (path: string, text: string): string => {
  try {
    return readAnimation(text).settings.title;
  } catch {
    return path.split("/").pop()!;
  }
};

export class MemoryAnimations extends MemoryPictures implements AnimationOps {
  /** The programs that may start by themselves, for this session. */
  private known = new Set<string>();

  private animationText(path: string): string {
    const bytes = isAnimationPath(path) ? this.pictures.bytesOf(path) : undefined;
    if (!bytes) throw new Error(`There is no animation at ${path}`);
    return new TextDecoder().decode(bytes);
  }

  private opened(path: string, text: string): AnimationDoc {
    return { path, text, hash: contentHash(text), codeHash: sha256Hex(bytesOf(readAnimation(text).code)) };
  }

  async animations(): Promise<AnimationInfo[]> {
    const out: AnimationInfo[] = [];
    for (const { path } of this.pictures.list()) {
      if (!isAnimationPath(path)) continue;
      let file: AnimationFile;
      try {
        file = readAnimation(this.animationText(path));
      } catch {
        continue;
      }
      const { title, description, steps, inputs, still } = file.settings;
      out.push({ path, title, description: description ?? null, width: file.width, height: file.height, steps: steps ?? [], inputs: inputs ?? [], drawn: still?.of === (await drawnFrom(file)) });
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** An animation uses the files its inputs name. */
  override async assetsUsage(): Promise<Record<string, AssetUsage>> {
    const out = await super.assetsUsage();
    for (const { path, title, inputs } of await this.animations())
      for (const file of new Set(inputs.flatMap((input) => input.asset ?? []))) ((out[file] ??= { notes: [], boards: [], decks: [] }).animations ??= []).push({ path, title });
    return out;
  }

  async animation(path: string): Promise<AnimationDoc> {
    return this.opened(path, this.animationText(path));
  }

  async createAnimation({ settings, code, still }: NewAnimation): Promise<AnimationDoc> {
    const text = writeAnimation({ settings, code, still: still ?? undefined });
    const { path } = this.pictures.add(`${settings.title}${EXTENSION}`, bytesOf(text), {}, "person", this.now());
    const made = this.opened(path, text);
    this.known.add(made.codeHash);
    return made;
  }

  async editAnimation(path: string, change: AnimationEdit, baseHash?: string | null): Promise<AnimationDoc> {
    const before = this.animationText(path);
    if (baseHash && baseHash !== contentHash(before)) throw new Error("This animation changed since it was read. Read it again and make the change on what it says now");
    const text = editAnimation(before, change);
    if (text !== before) this.pictures.replace(path, bytesOf(text));
    const made = this.opened(path, text);
    if (change.code !== undefined) this.known.add(made.codeHash);
    return made;
  }

  async trashAnimation(path: string): Promise<string> {
    const text = this.animationText(path);
    const when = this.freeStamp();
    const trashed = `.trash/${when}/${path}`;
    this.data.trash[trashed] = { text, when, original: path };
    this.pictures.remove(path);
    this.persist();
    return trashed;
  }

  async restoreAnimation(trashed: string): Promise<string> {
    const entry = this.data.trash[trashed];
    if (!entry || !isAnimationPath(entry.original)) throw new Error(`No animation at ${trashed}`);
    const { path } = this.pictures.add(entry.original.split("/").pop()!, bytesOf(entry.text), {}, "person", this.now());
    delete this.data.trash[trashed];
    this.persist();
    return path;
  }

  async animationKnown(codeHash: string): Promise<boolean> {
    return this.known.has(codeHash);
  }

  async animationsToDraw(): Promise<string[]> {
    // No agent writes here.
    return [];
  }

  async allowAnimation(codeHash: string): Promise<void> {
    this.known.add(codeHash);
  }

  override async trash(path: string): Promise<string> {
    return isAnimationPath(path) ? this.trashAnimation(path) : super.trash(path);
  }

  override async listTrash(): Promise<Trashed[]> {
    return (await super.listTrash()).map((item) => (isAnimationPath(item.original) ? { ...item, title: titleOf(item.original, this.data.trash[item.trashed]!.text) } : item));
  }

  override async restore(trashed: string): Promise<NoteFile> {
    if (isAnimationPath(trashed)) throw new Error(`${trashed} is an animation; restore it as one`);
    return super.restore(trashed);
  }
}
