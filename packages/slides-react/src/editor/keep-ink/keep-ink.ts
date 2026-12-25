// What was drawn in a talk, after it: the show lets the ink go, unless the person says that it belongs to the slides now.

import type { Stroke } from "../../present/ink/model.ts";
import { inkPicture } from "../../present/ink/picture.ts";
import { image } from "../factory.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";

export type DrawnInk = ReadonlyMap<string, readonly Stroke[]>;

const asks = new WeakMap<EditorUi, DrawnInk>();
export const inkOf = (ui: EditorUi): DrawnInk | undefined => asks.get(ui);

/** Asks whether to keep what was drawn on slides that are still there; nothing is asked when nothing was. */
export function askToKeep(session: EditorSession, ui: EditorUi, drawn: DrawnInk): void {
  const here = new Map([...drawn].filter(([id, strokes]) => strokes.length > 0 && session.deck.slides.some((slide) => slide.id === id)));
  if (here.size === 0) return;
  asks.set(ui, here);
  ui.openDialog("keep-ink");
}

/** Puts each slide's ink on it as one picture over the whole slide, all as one step of undo. */
export async function keepInk(session: EditorSession, drawn: DrawnInk): Promise<void> {
  const { size, title } = session.deck;
  const pictures = await Promise.all(
    [...drawn].map(async ([slide, strokes], i) => ({
      slide,
      path: await session.host.addImage(`${title || "talk"} drawing ${i + 1}.svg`, new TextEncoder().encode(inkPicture(strokes, size)), { source: "file" }),
    })),
  );
  session.run(() =>
    session.core.applyBatch(pictures.map(({ slide, path }) => ["add_elements", { slide, elements: [image(path, { x: 0, y: 0, w: size.w, h: size.h }, "Drawn in the talk")] }] as Parameters<EditorSession["core"]["applyBatch"]>[0][number])),
  );
}
