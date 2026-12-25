// The slides' pictures the window holds, by name (picture-key.ts), as addresses an <img> can show. So many at most and so many bytes; the
// ones shown longest ago go first. Behind them are those kept between starts (picture-disk.ts).

import { useSyncExternalStore } from "react";

import { touch } from "../../../lib/lru";
import { useWorkspace } from "../../workspace/store";
import { type Face, readFaces, readPictures, vaultPart, writeFace, writePicture } from "./picture-disk";

/** Pictures held at most, and the room they may take. */
export const MOST_HELD = 1500;
export const MOST_BYTES = 64 * 1024 * 1024;

interface Held {
  url: string;
  bytes: number;
}

const held = new Map<string, Held>();
let room = 0;
const waiting = new Map<string, Set<() => void>>();

const tell = (key: string): void => waiting.get(key)?.forEach((listener) => listener());

function letGo(key: string): void {
  const picture = held.get(key);
  if (!picture) return;
  held.delete(key);
  room -= picture.bytes;
  URL.revokeObjectURL(picture.url);
}

function hold(key: string, picture: Blob): void {
  letGo(key);
  held.set(key, { url: URL.createObjectURL(picture), bytes: picture.size });
  room += picture.size;
  for (const oldest of held.keys()) {
    if (held.size <= MOST_HELD && room <= MOST_BYTES) break;
    // One that a card shows stays: it would be asked for again at once.
    if (oldest !== key && !waiting.has(oldest)) letGo(oldest);
  }
  tell(key);
}

export const pictureAt = (key: string): string | undefined => touch(held, key)?.url;
export const holds = (key: string): boolean => held.has(key);

/** Keeps a picture that was just drawn; a `lasting` one for the next start too. */
export function keepPicture(key: string, picture: Blob, lasting: boolean): void {
  hold(key, picture);
  const vault = vaultPart();
  // Not kept: it is drawn again after the next start.
  if (lasting && vault) void writePicture(vault, key, picture).catch(() => {});
}

/** Brings pictures of an earlier start back. Answers those that were there. */
export async function recall(keys: readonly string[]): Promise<Set<string>> {
  const missing = keys.filter((key) => !held.has(key));
  const back = new Set(keys.filter((key) => held.has(key)));
  const vault = vaultPart();
  if (!vault || missing.length === 0) return back;
  // One that cannot be read is drawn again.
  const found = await readPictures(vault, missing).catch(() => new Map<string, Blob>());
  for (const [key, picture] of found) {
    if (!held.has(key)) hold(key, picture);
    back.add(key);
  }
  return back;
}

/** The address of a picture, as soon as there is one. */
export function usePicture(key: string | null): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      if (key === null) return () => {};
      let listeners = waiting.get(key);
      if (!listeners) waiting.set(key, (listeners = new Set()));
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && waiting.get(key) === listeners) waiting.delete(key);
      };
    },
    () => (key === null ? undefined : held.get(key)?.url),
  );
}

// ── What each deck's card showed last ──

let faces = new Map<string, Face>();
let facesOf: string | null = null;
const listeners = new Set<() => void>();

/** Pictures of an earlier start brought back together. */
const TOGETHER = 40;

/** Reads the open vault's faces and brings their pictures back, a few at a time, those of `first` before the others. */
export async function openFaces(first: readonly string[]): Promise<void> {
  const vault = vaultPart();
  if (vault === facesOf) return;
  facesOf = vault;
  faces = new Map();
  if (!vault) return;
  // Without them the cards draw their slides, as on the first visit.
  const read = await readFaces(vault).catch(() => new Map<string, Face>());
  if (facesOf !== vault) return;
  faces = new Map([...read, ...faces]);
  const keys = [...new Set([...first.flatMap((path) => read.get(path)?.key ?? []), ...[...read.values()].map((face) => face.key)])].slice(0, MOST_HELD);
  for (let at = 0; at < keys.length && facesOf === vault; at += TOGETHER) {
    await recall(keys.slice(at, at + TOGETHER));
    for (const listener of [...listeners]) listener();
  }
}

export const faceOf = (path: string): Face | undefined => faces.get(path);

export function useFace(path: string): Face | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => faces.get(path),
  );
}

export function keepFace(path: string, face: Face): void {
  const before = faces.get(path);
  if (before && before.key === face.key && before.modified === face.modified && before.size === face.size) return;
  faces.set(path, face);
  const vault = vaultPart();
  // Not kept: the card finds its slide by reading the deck.
  if (vault && vault === facesOf) void writeFace(vault, path, face).catch(() => {});
}

/** Lets go of the faces of decks that are gone. */
export function sweepFaces(there: ReadonlySet<string>): void {
  const vault = vaultPart();
  if (!vault || vault !== facesOf) return;
  for (const path of [...faces.keys()]) {
    if (there.has(path)) continue;
    faces.delete(path);
    // Left behind it takes a line, and is swept the next time.
    void writeFace(vault, path, null).catch(() => {});
  }
}

/** Another vault has pictures of its own. */
useWorkspace.subscribe((now, was) => {
  if (now.client !== was.client && vaultPart() !== facesOf) resetPictures();
});

export function resetPictures(): void {
  for (const key of [...held.keys()]) letGo(key);
  faces = new Map();
  facesOf = null;
}
