// The small card under the selection bar's Comment item: a field for why the
// words matter, saved with the highlight. However it is left (Escape, a press
// beside it, another tab, the page closed), what was typed is saved; only an
// empty card just goes.

import { giveFocus } from "../../ui/place";
import { openLayer } from "../../ui/layers";
import { stayInside, type Anchor } from "../../ui/stay-inside";
import { composing } from "../pages/editor/ui/ime";
import { el } from "../pages/editor/ui/dom";
import { commentKeeper, type SaveComment } from "./comment-keeper";

let open: (() => void) | null = null;

/** Saves and closes the card, if one is open: its page goes out of sight. */
export const leaveCommentPop = (): void => open?.();

interface Options {
  /** What the words are kept under while they wait. */
  key: string;
  anchor: Anchor;
  /** The pane it stays inside. */
  bounds: HTMLElement | null;
  /** Gives the focus back to the text. */
  back(): void;
  /** Saves the highlight with the comment (never empty). False when that did not work. */
  onSave: SaveComment;
}

export function openCommentPop({ key, anchor, bounds, back, onSave }: Options): void {
  open?.();
  const keeper = commentKeeper({ key, saved: "", save: onSave, fresh: true });
  const card = el("form", "kasten-sel-bar kasten-sel-pop");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Comment on the selected words");
  const field = el("textarea", "", { rows: 3, placeholder: "Why this passage matters…" });
  field.value = keeper.start;
  field.setAttribute("aria-label", "Comment");
  const save = el("button", "ui-btn is-primary is-sm", { type: "submit", textContent: "Highlight" });
  const note = el("div", "kasten-sel-note");
  note.append(field, save);
  card.append(note);

  const layer = openLayer();
  const leave = () => {
    if (open !== leave) return;
    open = null;
    const focused = card.contains(document.activeElement);
    document.removeEventListener("pointerdown", away, true);
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", leave);
    stop();
    layer.close();
    card.remove();
    void keeper.keep();
    if (focused) back();
  };
  const away = (event: Event) => {
    if (layer.isTop() && !card.contains(event.target as Node)) leave();
  };
  const hidden = () => document.hidden && leave();
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !layer.isTop() || composing(event)) return;
    event.preventDefault();
    leave();
  };
  card.addEventListener("submit", (event) => {
    event.preventDefault();
    leave();
  });
  field.addEventListener("input", () => keeper.write(field.value));
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    leave();
  });
  document.body.append(card);
  open = leave;
  const stop = stayInside(card, anchor, bounds, () => queueMicrotask(leave));
  document.addEventListener("pointerdown", away, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", leave);
  giveFocus(field);
}
