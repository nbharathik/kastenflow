// The looks the lists of the editor offer: what picking each does, named for a screen reader.

import type { Colors, Fonts } from "@kasten-slides/wasm";

import type { EditorSession } from "../session/session.ts";
import type { Look } from "./draft.ts";

export const themeLook = (name: string): Look => ({ name, operations: [["apply_theme", { name }]] });

export const colorsLook = (name: string, colors: Partial<Colors>): Look => ({ name, operations: [["edit_theme", { patch: { colors } }]] });

export const fontsLook = (name: string, { heading, body }: Pick<Fonts, "heading" | "body">): Look => ({ name, operations: [["edit_theme", { patch: { fonts: { heading, body } } }]] });

/** The shown slide on the layout called `layout`; null when it is on it. */
export function layoutLook(session: EditorSession, layout: string): Look | null {
  const { id, layout: current } = session.slide;
  if (layout === current) return null;
  const name = session.deck.theme.layouts.find((l) => l.name === layout)?.label ?? layout;
  return { name, operations: [["set_layout", { slide: id, layout }]] };
}
