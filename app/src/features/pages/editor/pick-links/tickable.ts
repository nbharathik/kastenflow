// What tells a link's own view that it is a checkbox now: it has a role of its
// own, "link", and says which of the two it is.

import type { Decoration } from "@milkdown/kit/prose/view";

export const TICKABLE = { tickable: true } as const;

export const isTickable = (decorations: readonly Decoration[]): boolean => decorations.some((d) => (d.spec as { tickable?: boolean }).tickable === true);
