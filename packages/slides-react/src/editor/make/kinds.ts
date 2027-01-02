// What the window "Insert a …" makes: the things on a slide that are made of something a person fills in. Each is chosen, filled in and looked
// at there first, and goes on the slide with "Insert".

import type { CompositeKind } from "../composite-kinds.ts";
import type { BlockKind } from "../ideas/blocks.ts";

/** The composites that are filled in with the settings they have in the format options. */
export type FilledKind = Extract<CompositeKind, "code" | "math" | "chat" | "token-probs" | "card-grid" | "timer" | "qr">;

/** What is to be made, and which of its choices is picked at first. */
export type MakeAsked =
  | { kind: "chart"; chart?: "bar" | "line" | "pie" }
  | { kind: "table" }
  | { kind: "block"; block: BlockKind }
  /** A diagram written as text; `edit` is the one that is selected, written again. */
  | { kind: "mermaid"; edit?: boolean }
  | { kind: FilledKind };

const FILLED: Readonly<Record<FilledKind, true>> = { code: true, math: true, chat: true, "token-probs": true, "card-grid": true, timer: true, qr: true };

/** Whether the window makes this kind. The others need an address or a work first, which their own dialogs ask for, or nothing at all. */
export const isFilled = (kind: CompositeKind): kind is FilledKind => kind in FILLED;
