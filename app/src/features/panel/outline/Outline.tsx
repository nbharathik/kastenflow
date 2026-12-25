// The page's outline: its headings from the live editor. The one being read is
// marked, and a click or Enter moves the page there with the caret in it.

import "./outline.css";

import { memo, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useFlip, useNow } from "../../../lib/flip";
import { scrollMotion } from "../../../lib/motion";
import { PanelGroup } from "../../../ui/SidePanel";
import { drawnEntries, entriesInText, entriesOf, usePageRead, type Editor, type Entry, type Root } from "./page-read";
import { useHeadingInView } from "./use-heading-in-view";

const sameEntries = (a: Entry[], b: Entry[]) => a.length === b.length && a.every((e, i) => e.text === b[i]!.text && e.level === b[i]!.level && e.nth === b[i]!.nth);

/** A heading by its words; `nth` tells those that say the same apart. */
const keyOf = (h: Entry) => `${h.nth} ${h.text}`;

interface OutlineProps {
  root: Root;
  editor?: Editor;
  ready?: number;
  /** The page's Markdown, for the headings until the editor is there. */
  body: string;
}

export const Outline = memo(
  function Outline({ root, editor, ready = 0, body }: OutlineProps) {
    const read = useMemo(() => entriesOf(editor), [editor]);
    const headings = usePageRead(root, read, () => entriesInText(body), sameEntries, ready);
    if (headings.length === 0) return null;
    return (
      <PanelGroup name="outline" title="Outline">
        <Headings headings={headings} root={root} editor={editor} />
      </PanelGroup>
    );
  },
  // The body only stands in at the start: typing in it draws nothing here.
  (was, now) => was.root === now.root && was.editor === now.editor && was.ready === now.ready,
);

/** Drawn only while the group is open, so that nothing follows the page's scroll for a list nobody sees. */
function Headings({ headings, root, editor }: { headings: Entry[]; root: Root; editor: Editor }) {
  const [current, going] = useHeadingInView(root, headings);
  const [focused, setFocused] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  // Parts that changed places glide. A heading that is being written is another one with each letter: that moves nothing.
  const order = headings.map(keyOf).join("\n");
  const names = headings.map(keyOf).sort().join("\n");
  useFlip(list, order, useNow(names) !== names);
  const top = Math.min(...headings.map((h) => h.level));
  const stop = Math.min(focused ?? Math.max(current, 0), headings.length - 1);

  const go = (at: number) => {
    const h = headings[at]!;
    going(at);
    // The editor opens what hides the heading (a fold, a toggle), scrolls to it and takes the caret there.
    if (editor?.current?.showHeading?.(h.text, h.nth, true)) return;
    drawnEntries(headings, root.current)[at]?.scrollIntoView({ behavior: scrollMotion(), block: "start" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = headings.length - 1;
    const to = { ArrowDown: stop + 1, j: stop + 1, ArrowUp: stop - 1, k: stop - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    list.current?.querySelectorAll("button")[Math.max(0, Math.min(to, last))]?.focus();
  };
  return (
    <ol ref={list} className="kasten-outline" onKeyDown={onKeyDown} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(null)}>
      {headings.map((h, i) => (
        <li key={i} data-flip={keyOf(h)}>
          <button
            type="button"
            className="ui-side-row"
            style={{ paddingLeft: `${(h.level - top) * 12 + 6}px` }}
            title={h.text}
            tabIndex={i === stop ? 0 : -1}
            aria-current={i === current ? "location" : undefined}
            onFocus={() => setFocused(i)}
            onClick={() => go(i)}
          >
            <span>{h.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
