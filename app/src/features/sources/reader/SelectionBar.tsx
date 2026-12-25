// What a selection in the reader offers: a highlight in one of five colours
// (or the keys 1 to 5), and a comment with it (C). The colour used last is
// marked, and is the one a comment's highlight gets. Once words are typed they
// are kept: leaving the box in any way makes the highlight with its comment.

import "../colors.css";
import "./reader-marks.css";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../../lib/keys";
import type { HighlightColor } from "../../../lib/vault/types";
import { Button, IconButton } from "../../../ui/Button";
import { openLayer, type Layer } from "../../../ui/layers";
import { focusMovedOn, placeOf, returnTo, type Place } from "../../../ui/place";
import { useStayInside, type Box } from "../../../ui/stay-inside";
import { commentKeeper, draftOf, useLeaving, type CommentKeeper } from "../../annotations/comment-keeper";
import { colorOfKey, isKeyNow, keyNow } from "../../annotations/highlight-keys";
import { composing } from "../../pages/editor/ui/ime";
import { usePrefs } from "../../workspace/prefs";
import { COLOR_NAMES, HIGHLIGHT_COLORS } from "../colors";
import { keepColor, lastColor } from "../last-color";

export { keepColor, lastColor };

/** Words whose highlight could not be saved wait here for the next comment. */
const DRAFT = "selection";

interface Props {
  /** The selected words' box in window pixels, as the bar opens. */
  anchor: Box;
  /** The pane it stays inside: what scrolls the pages. */
  bounds: HTMLElement;
  /** Makes the highlight. Where it answers with a promise, null or false means that it was not kept: the comment then waits. */
  onPick(color: HighlightColor, comment: string | null): unknown;
  onClose(): void;
}

export function SelectionBar({ anchor, bounds, onPick, onClose }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [last] = useState(lastColor);
  const single = usePrefs((s) => s.singleKeys);
  const layer = useRef<Layer | null>(null);
  const keeper = useRef<CommentKeeper | null>(null);
  /** The highlight was made, or the bar put away: nothing more is made from it. */
  const done = useRef(false);

  const pick = (color: HighlightColor) => {
    keepColor(color);
    if (comment?.trim()) return leave(color);
    done.current = true;
    onPick(color, null);
  };
  /** Makes the highlight with what is typed; without words the bar just goes. */
  const leave = (color = lastColor()) => {
    if (done.current) return;
    done.current = true;
    if (comment?.trim() && keeper.current) {
      picking.current = color;
      void keeper.current.keep();
    }
    onClose();
  };
  const picking = useRef<HighlightColor>("yellow");
  const latest = useRef({ onPick, leave, typed: false });
  latest.current = { onPick, leave, typed: Boolean(comment?.trim()) };

  const write = () => {
    if (comment?.trim()) return bar.current?.querySelector("textarea")?.focus();
    if (comment !== null) return setComment(null);
    // The words belong to this selection, also when they are tried again later.
    const make = latest.current.onPick;
    keeper.current = commentKeeper({ key: DRAFT, saved: "", fresh: true, save: (text) => make(picking.current, text) });
    setComment(draftOf(DRAFT) ?? "");
  };

  // With words typed a bar out of view would hide them: they are saved. Without, it waits for the selection to come back.
  useStayInside(bar, anchor, bounds, comment?.trim() ? () => latest.current.leave() : undefined);
  useLeaving(() => latest.current.typed && latest.current.leave());

  // The keyboard goes back to where it was before the comment took it.
  const before = useRef<Place>([]);
  useLayoutEffect(() => {
    const mine = bar.current;
    before.current = placeOf(document.activeElement);
    return () => {
      if (!focusMovedOn(mine)) returnTo(before.current);
    };
  }, []);

  useEffect(() => {
    const mine = openLayer();
    layer.current = mine;
    return mine.close;
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !layer.current?.isTop() || composing(event)) return;
      event.preventDefault();
      latest.current.leave();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!layer.current?.isTop() || bar.current?.contains(target)) return;
      // The scroll bar moves the pages; the bar goes along.
      if (target === bounds && event.clientX > bounds.getBoundingClientRect().left + bounds.clientWidth) return;
      latest.current.leave();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [bounds]);

  useEffect(() => {
    if (comment !== null) return;
    const onKey = (event: KeyboardEvent) => {
      // Keys typed in a field, here or in another pane, are not colours.
      if (!freeKey(event) || event.repeat || modalOpen() || !inFocusedPane(bar.current)) return;
      const color = colorOfKey(event);
      if (color) pick(color);
      else if (isKeyNow(event, "C", "KeyC")) write();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div
      ref={bar}
      className="kasten-sel-bar"
      role="toolbar"
      aria-label="Highlight the selection"
      onPointerUp={(e) => e.stopPropagation()}
      // The selection and the focus stay where they are.
      onMouseDown={(e) => !(e.target instanceof HTMLTextAreaElement) && e.preventDefault()}
    >
      <div className="kasten-sel-row">
        {HIGHLIGHT_COLORS.map((color, i) => (
          <button key={color} type="button" className={`kasten-hl-swatch is-${color}${color === last ? " is-last" : ""}`} aria-label={`Highlight ${COLOR_NAMES[color].toLowerCase()}`} title={`${COLOR_NAMES[color]} (${keyNow(String(i + 1), single)})`} onClick={() => pick(color)} />
        ))}
        <span className="kasten-sel-sep" />
        <IconButton size="sm" icon="chat" label="Comment" title={`Comment (${keyNow("C", single)})`} aria-expanded={comment !== null} onClick={write} />
      </div>
      {comment !== null && (
        <form
          className="kasten-sel-note"
          onSubmit={(e) => {
            e.preventDefault();
            leave();
          }}
        >
          <textarea
            autoFocus
            rows={3}
            value={comment}
            placeholder="Why this passage matters…"
            aria-label="Comment"
            onChange={(e) => {
              keeper.current?.write(e.target.value);
              setComment(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
              e.preventDefault();
              leave();
            }}
          />
          <Button type="submit" size="sm" tone="primary">
            Highlight
          </Button>
        </form>
      )}
    </div>
  );
}
