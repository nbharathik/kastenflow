// One more item in a part, or one fewer: one engine call, so one step of undo. The other items glide to their new places, and the name
// of a new one is opened with its words selected, so the next thing typed is what it says.

import { flushSync } from "react-dom";

import type { Element, GrownPart } from "@kasten-slides/wasm";

import { type Spot, glideElements } from "../canvas/glide.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { pickedPart } from "./part.ts";

/** The page the slide is drawn on, noted by the layer over it: a part held as a whole has pieces the canvas does not follow. */
const pages = new WeakMap<EditorUi, HTMLElement>();
export const notePage = (ui: EditorUi, page: HTMLElement): void => void pages.set(ui, page);

/** How long a field of the side panel is waited for, in frames: the panel is loaded when it is first opened. */
const PATIENCE = 60;

function spotsIn(session: EditorSession, id: string): Map<string, Spot> {
  const part = findElement(session.slide.elements, id);
  const children: readonly Element[] = part?.type === "group" ? part.children : [];
  return new Map(children.map((e) => [e.id, { x: e.x ?? 0, y: e.y ?? 0, w: e.w ?? 0, h: e.h ?? 0, rotation: e.rotation ?? 0 }]));
}

/** Glides the pieces of a part from where they were. */
function glideFrom(session: EditorSession, ui: EditorUi, id: string, was: ReadonlyMap<string, Spot>): void {
  const page = pages.get(ui);
  const root = page?.isConnected ? page.querySelector<HTMLElement>(".ks-page-scale") : null;
  const { zoom, fitZoom } = ui.state;
  if (page && root) glideElements(root, page, was, spotsIn(session, id), zoom === "fit" ? fitZoom : zoom);
}

/** Selects the words of the open text box; in an agenda, of its one line. */
function selectWords(ui: EditorUi, paragraph: number | null): void {
  const text = ui.state.text;
  if (!text) return;
  if (paragraph === null) return text.selectAll();
  const line = document.activeElement?.closest(".ks-text-layer")?.querySelectorAll(".ks-p")[paragraph];
  if (line) document.getSelection()?.selectAllChildren(line);
}

/** Puts the caret in the title of a card in the side panel, where the words of a card are written. */
function writeCard(ui: EditorUi, item: number): void {
  const root = pages.get(ui)?.closest(".ks-editor");
  ui.openPanel("format");
  const look = (left: number): void => {
    const field = root?.querySelector<HTMLInputElement>(`input[aria-label="Title of card ${item + 1}"]`);
    if (field) {
      field.focus();
      field.select();
    } else if (left > 0) requestAnimationFrame(() => look(left - 1));
  };
  requestAnimationFrame(() => look(PATIENCE));
}

/** Runs the change and draws it, with what was typed so far in the deck first. */
function change(session: EditorSession, ui: EditorUi, id: string, entered: boolean, input: { change: "add" | "remove"; at?: number }, then: (done: GrownPart) => void): void {
  session.commitOpen();
  // The open box is closed on the page too: it would go on with the words it has.
  if (session.state.editing !== null) flushSync(() => session.stopEditing());
  const was = spotsIn(session, id);
  flushSync(() => {
    const done = session.glide(() => session.run(() => session.core.apply("grow_part", { slide: session.state.slideId, id, ...input })));
    if (done) then(done.output);
  });
  // Inside the part its pieces are the elements in view, which the canvas glides itself.
  if (!entered) glideFrom(session, ui, id, was);
}

/** Adds an item after the one picked, or at the end, and opens its name. */
export function addItem(session: EditorSession, ui: EditorUi): void {
  const part = pickedPart(session);
  if (!part?.parts.end) return;
  const { element, item, entered } = part;
  change(session, ui, element.id, entered, { change: "add", ...(item === null ? {} : { at: item + 1 }) }, (done) => {
    if (element.type !== "group" || !done.title) return writeCard(ui, done.item);
    if (!entered) session.enterGroup(element.id, done.title);
    session.startEditing(done.title);
  });
  const now = session.state.editing === null ? null : pickedPart(session);
  if (now) selectWords(ui, now.parts.items.at(item === null ? -1 : item + 1)?.paragraph ?? null);
}

/** Takes the picked item away, or the last one, and the others close up. The part stays picked. */
export function removeItem(session: EditorSession, ui: EditorUi): void {
  const part = pickedPart(session);
  if (!part?.parts.canRemove) return;
  const { element, item, entered } = part;
  change(session, ui, element.id, entered, { change: "remove", ...(item === null ? {} : { at: item }) }, () => {
    // The item that was picked is gone: the part is what is left to go on with.
    if (entered) session.leaveGroup();
  });
}
