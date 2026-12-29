// Where you came from and where you were: the boards you went through to
// reach a nested one (the breadcrumb leads back through them), and each
// board's view, so going back up returns to the same spot. The way back is
// kept for this window only, the views of the last boards with the vault's
// window (vault-window.ts), so that a board opens where it was left after a
// restart too.

import type { Viewport } from "@xyflow/react";

import { keep, kept, openRecord } from "../../workspace/vault-window";

const trails = new Map<string, string[]>();
let views = new Map<string, Viewport>();
/** Boards whose view is kept over a restart. */
const MOST_KEPT = 60;
/** Moves made one after the other are written down once. */
const WRITE_AFTER_MS = 400;
/** The vault that `views` is about. */
let vault: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readKept(): Map<string, Viewport> {
  const saved = kept()?.boardViews;
  if (typeof saved !== "object" || saved === null) return new Map();
  return new Map(
    Object.entries(saved).flatMap(([path, view]): [string, Viewport][] => (Array.isArray(view) && num(view[0]) && num(view[1]) && num(view[2]) && view[2] > 0 ? [[path, { x: view[0], y: view[1], zoom: view[2] }]] : [])),
  );
}

function write(): void {
  if (timer === undefined) return;
  clearTimeout(timer);
  timer = undefined;
  if (vault !== null && openRecord() === vault) keep({ boardViews: Object.fromEntries([...views].slice(-MOST_KEPT).map(([path, { x, y, zoom }]) => [path, [Math.round(x), Math.round(y), Math.round(zoom * 1000) / 1000]])) });
}

if (typeof window !== "undefined") window.addEventListener("pagehide", write);

/** Another vault has boards of its own, under the same paths perhaps. */
function sameVault(): void {
  const now = openRecord();
  if (now === vault) return;
  clearTimeout(timer);
  timer = undefined;
  // What was seen before any vault was open is this one's.
  views = new Map([...readKept(), ...(vault === null ? views : [])]);
  vault = now;
}

const later = () => void (timer ??= setTimeout(write, WRITE_AFTER_MS));

/** Boards renamed while their canvas was open, old path to new. */
const renamed = new Map<string, string>();

/** Remembers going from `parent` into `child`. Going into a board already
 * on the way cuts the way back to it. */
export function entered(parent: string, child: string): void {
  const way = [...(trails.get(parent) ?? []), parent];
  const cut = way.indexOf(child);
  trails.set(child, cut >= 0 ? way.slice(0, cut) : way);
}

/** The boards on the way to `path`, outermost first. */
export function trailOf(path: string): string[] {
  return trails.get(path) ?? [];
}

export function rememberView(path: string, view: Viewport): void {
  // The canvas of a board just renamed closes after the name changed: what it says is for the new one.
  const now = renamed.get(path);
  renamed.delete(path);
  sameVault();
  views.delete(now ?? path);
  views.set(now ?? path, view);
  later();
}

/** The board at `from` is now at `to`: its view and the way to it go along. */
export function trailFollows(from: string, to: string): void {
  sameVault();
  const view = views.get(from);
  if (view) views.set(to, view);
  views.delete(from);
  renamed.delete(to);
  if (view) {
    renamed.set(from, to);
    later();
  }
  const way = trails.get(from);
  trails.delete(from);
  if (way) trails.set(to, way);
  for (const [child, boards] of trails) if (boards.includes(from)) trails.set(child, boards.map((path) => (path === from ? to : path)));
}

/** How the board was last seen, in this run or an earlier one. */
export function viewOf(path: string): Viewport | undefined {
  sameVault();
  return views.get(path);
}

/** Forgets everything (tests). */
export function forgetTrails(): void {
  trails.clear();
  views = new Map();
  vault = openRecord();
  renamed.clear();
}
