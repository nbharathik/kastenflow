// Where you came from and where you were: the boards you went through to
// reach a nested one (the breadcrumb leads back through them), and each
// board's view, so going back up returns to the same spot. Kept for this
// window only.

import type { Viewport } from "@xyflow/react";

const trails = new Map<string, string[]>();
const views = new Map<string, Viewport>();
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
  views.set(now ?? path, view);
}

/** The board at `from` is now at `to`: its view and the way to it go along. */
export function trailFollows(from: string, to: string): void {
  const view = views.get(from);
  if (view) views.set(to, view);
  views.delete(from);
  renamed.delete(to);
  if (view) renamed.set(from, to);
  const way = trails.get(from);
  trails.delete(from);
  if (way) trails.set(to, way);
  for (const [child, boards] of trails) if (boards.includes(from)) trails.set(child, boards.map((path) => (path === from ? to : path)));
}

/** How the board was last seen in this window, if it was. */
export function viewOf(path: string): Viewport | undefined {
  return views.get(path);
}

/** Forgets everything (tests). */
export function forgetTrails(): void {
  trails.clear();
  views.clear();
  renamed.clear();
}
