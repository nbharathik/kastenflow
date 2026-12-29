// One animation saved as a file in the person's downloads: its still, a picture of each step, a film, or a web page that is alive.

import "./setup";

import { EXTENSION, type FilmKind, filmKinds, filmOf, LIGHT, pngOf, stepsOf } from "@kasten-slides/animation";

import type { VaultClient } from "../../lib/vault/types";
import { stillFile, stillPng, webPage, widthOf } from "./export";
import { openAnimation } from "./use-animation";

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1, -EXTENSION.length);
const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());
const encoded = (text: string): Uint8Array => new TextEncoder().encode(text);

const FILMS: Record<FilmKind, string> = { mp4: "video/mp4", webm: "video/webm", gif: "image/gif" };

/** The still, without the program; resolves to where it went. */
export async function saveStill(client: VaultClient, path: string, kind: "svg" | "png", signal?: AbortSignal): Promise<string> {
  const bytes = kind === "svg" ? encoded(await stillFile(client, path, signal)) : await stillPng(client, path, { signal });
  signal?.throwIfAborted();
  return client.saveDownload(`${nameOf(path)}.${kind}`, bytes, kind === "svg" ? "image/svg+xml" : "image/png");
}

/** A PNG of each step as it stands at its end, numbered in their order; resolves to where they went. */
export async function saveSteps(client: VaultClient, path: string, signal?: AbortSignal): Promise<string[]> {
  const { file, inputs } = await openAnimation(client, path);
  const steps = await stepsOf(file, { inputs, theme: LIGHT, signal });
  const digits = String(steps.length).length;
  const places: string[] = [];
  for (const [i, { svg, name }] of steps.entries()) {
    const png = await bytesOf(await pngOf(svg, file, widthOf(file)));
    signal?.throwIfAborted();
    // A slash in a step's name would be read as a folder.
    const title = `${nameOf(path)} ${String(i + 1).padStart(digits, "0")} ${name.replace(/[\\/]+/g, "-")}`.trim();
    places.push(await client.saveDownload(`${title.slice(0, 100).trim()}.png`, png, "image/png"));
  }
  return places;
}

export interface SaveFilmOptions {
  signal?: AbortSignal;
  /** From 0 to 1. */
  onProgress?: (part: number) => void;
}

/** A film of all of it. Nothing is saved once `signal` has stopped it. */
export async function saveFilm(client: VaultClient, path: string, kind: FilmKind, { signal, onProgress }: SaveFilmOptions = {}): Promise<string> {
  const { file, inputs } = await openAnimation(client, path);
  signal?.throwIfAborted();
  const { blob } = await filmOf(file, { kind, inputs, theme: LIGHT, signal, onProgress });
  const bytes = await bytesOf(blob);
  signal?.throwIfAborted();
  return client.saveDownload(`${nameOf(path)}.${kind}`, bytes, FILMS[kind]);
}

/** A web page that holds the living animation, its program and its numbers, and needs nothing else. */
export async function saveWebPage(client: VaultClient, path: string, signal?: AbortSignal): Promise<string> {
  return client.saveDownload(`${nameOf(path)}.html`, encoded(await webPage(client, path, signal)), "text/html");
}

let kinds: Promise<FilmKind[]> | null = null;
/** The kinds of film this computer can make, the best first. A GIF always is one. */
export const filmKindsHere = (): Promise<FilmKind[]> => (kinds ??= filmKinds());
