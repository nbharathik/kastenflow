// A highlight, opened: its colour, its comment, and what to do with it: make it
// a card (or open the card it became), copy its words or a link to it, put it
// in a page as a quotation, have it explained, or remove it. The same for a
// highlight in a PDF and on a page kept from the web. What is typed is saved
// however the popup is left.

import "../colors.css";
import "./reader-marks.css";

import { useEffect, useRef, useState } from "react";

import type { HighlightColor } from "../../../lib/vault/source-types";
import { Button, IconButton } from "../../../ui/Button";
import { byKeyboard } from "../../../ui/last-input";
import { useStayInside, type Anchor } from "../../../ui/stay-inside";
import { Words } from "../../../ui/Words";
import { ColorRow } from "../../annotations/ColorRow";
import { useComment, useLeaving } from "../../annotations/comment-keeper";
import { colorOfKey } from "../../annotations/highlight-keys";
import { copyWords } from "../../annotations/page-marks";
import { cardOf, copyLink, editTarget, explainTarget, markOf, removeTarget, type HighlightTarget } from "../../annotations/target";
import { Popup } from "../../pages/page/Popup";
import { useWorkspace } from "../../workspace/store";
import { InsertHighlight } from "../compare/InsertHighlight";
import { useSources } from "../store";

interface Props {
  target: HighlightTarget;
  /** The highlight's place in window pixels as it is opened; it is followed as the pane scrolls. */
  anchor: Anchor;
  /** The pane it stays inside: what scrolls the highlight. */
  bounds: HTMLElement;
  onClose(): void;
}

/** The arrows pass over colours on the way to one: it is saved after this pause. */
const PASSING_MS = 400;
const NONE: never[] = [];
/** Its height is the pane's to say (reader-marks.css), not the window's. */
const FITTED = {};

export function HighlightPop({ target, anchor, bounds, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const list = useSources((s) => (target.kind === "pdf" ? s.highlights[target.source] : undefined)) ?? NONE;
  const mark = markOf(target, list);
  const [picked, setPicked] = useState<HighlightColor | null>(null);
  const [busy, setBusy] = useState(false);
  const [byKeys] = useState(byKeyboard);
  const removed = useRef(false);
  const where = target.kind === "pdf" ? `pdf:${target.source}` : `page:${target.note}`;
  const comment = useComment({
    key: `${where}:${mark.id}`,
    saved: mark.comment,
    save: (text) => removed.current || editTarget(target, mark.id, { comment: text }),
  });
  useStayInside(box, anchor, bounds, onClose);

  // Another colour, shown at once; one the arrows stopped on is saved a moment later, or as the popup goes.
  const passing = useRef<{ color: HighlightColor; timer: number } | null>(null);
  const saveColor = () => {
    const wait = passing.current;
    if (!wait) return;
    clearTimeout(wait.timer);
    passing.current = null;
    if (!removed.current && wait.color !== mark.color) void editTarget(target, mark.id, { color: wait.color }).then(() => setPicked((now) => (now === wait.color ? null : now)));
  };
  const saveLatest = useRef(saveColor);
  saveLatest.current = saveColor;
  const pickColor = (color: HighlightColor, on: boolean) => {
    clearTimeout(passing.current?.timer);
    setPicked(color);
    passing.current = { color, timer: window.setTimeout(() => saveLatest.current(), on ? PASSING_MS : 0) };
    if (!on) saveColor();
  };
  useLeaving(() => saveLatest.current());

  // The keys start on the colour it has, not on the first one.
  useEffect(() => {
    if (byKeys) box.current?.querySelector<HTMLElement>("[role='radio'][aria-checked='true']")?.focus({ preventScroll: true });
  }, [byKeys]);

  // The comment grows with its words, up to a few lines.
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [comment.text]);

  const openCard = (path: string) => useWorkspace.getState().openPath(path, "stack");
  const card = async () => {
    if (mark.card) {
      onClose();
      return openCard(mark.card);
    }
    setBusy(true);
    // The card takes the comment along, so that is saved first.
    const made = (await comment.keep()) ? await cardOf(target, mark.id) : null;
    setBusy(false);
    if (!made) return;
    onClose();
    openCard(made.meta.path);
  };

  const now = { ...target, highlight: { ...target.highlight, id: mark.id, comment: comment.text.trim() || null, ...(target.kind === "pdf" ? { text: mark.text } : {}) } } as HighlightTarget;
  return (
    <div ref={box} className="kasten-hl-place" onPointerUp={(e) => e.stopPropagation()}>
      <Popup label="Highlight" className="kasten-hl-pop" style={FITTED} firstFocused={byKeys} onClose={onClose}>
        <div
          className="kasten-hl-body"
          onKeyDown={(event) => {
            const color = event.target instanceof HTMLTextAreaElement ? null : colorOfKey(event.nativeEvent);
            if (!color) return;
            event.preventDefault();
            pickColor(color, false);
          }}
        >
          <ColorRow value={picked ?? mark.color} onPick={pickColor} />
          <textarea
            ref={field}
            className="kasten-hl-comment"
            rows={2}
            value={comment.text}
            placeholder="Add a comment…"
            aria-label="Comment"
            onChange={(e) => comment.write(e.target.value)}
            onBlur={() => void comment.keep()}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
              e.preventDefault();
              onClose();
            }}
          />
          <div className="kasten-hl-actions">
            <Button size="sm" tone="primary" className="kasten-hl-primary" disabled={busy} onClick={() => void card()}>
              <Words room="Open card">{mark.card ? "Open card" : busy ? "Making…" : "Make card"}</Words>
            </Button>
            <IconButton size="sm" icon="copy" label="Copy text" onClick={() => copyWords(mark.text, "Copied the highlight")} />
            <IconButton size="sm" icon="link" label="Copy link" onClick={() => copyLink(target, mark.id)} />
            <InsertHighlight quote={now} onDone={onClose} />
            <IconButton
              size="sm"
              icon="bulb"
              label="Explain"
              title="Explain in the chat"
              onClick={() => {
                onClose();
                void explainTarget(target, mark);
              }}
            />
            <IconButton
              size="sm"
              icon="trash"
              label="Remove"
              title={mark.card ? "Remove. Its card stays" : "Remove"}
              onClick={async () => {
                // Words typed go with it as they are: the undo brings them back.
                if (!(await comment.keep())) return;
                removed.current = true;
                onClose();
                await removeTarget(target.kind === "page" ? { ...target, highlight: { ...target.highlight, comment: comment.text.trim() || null } } : target, mark.id);
              }}
            />
          </div>
        </div>
      </Popup>
    </div>
  );
}
