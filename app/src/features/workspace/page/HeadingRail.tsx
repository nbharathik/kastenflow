// A page's headings at its right edge: a few short lines, the one being read
// the brightest. A press on them opens the list, to go from heading to heading.
// Where there is room beside the text the list stays open, on every page, until
// it is closed. Over the text it is a small window for one choice, and goes
// with the next press beside it.

import "./heading-rail.css";

import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { create } from "zustand";

import { atOnce } from "../../../lib/at-once";
import { scrollMotion } from "../../../lib/motion";
import { IconButton } from "../../../ui/Button";
import { drawnEntries, entriesInText, entriesOf, usePageRead, type Editor, type Entry, type Root } from "../../panel/outline/page-read";
import { useHeadingInView } from "../../panel/outline/use-heading-in-view";
import type { BodyStore } from "./use-page-editor";

/** One heading needs no list. */
const FEWEST = 2;
/** More lines than this are no picture of a page any more: then only some of the headings have one. */
const MOST_LINES = 40;
/** The list's width, and the least it can do with beside the text. */
const WIDEST = 234;
const NARROWEST = 180;
/** What is left free on each side of it. */
const AIR = 12;

const KEY = "kasten.headings";

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Whether the list stays open beside the text: once for all pages. */
const useStays = create<{ stays: boolean; stay(stays: boolean): void }>()((set) => ({
  stays: saved(),
  stay: (stays) => {
    set({ stays });
    try {
      localStorage.setItem(KEY, stays ? "1" : "0");
    } catch {
      // Storage can be off: then it is remembered until the window closes.
    }
  },
}));

const same = (a: Entry[], b: Entry[]) => a.length === b.length && a.every((e, i) => e.text === b[i]!.text && e.level === b[i]!.level && e.nth === b[i]!.nth);

interface Props {
  root: Root;
  editor: Editor;
  /** Counts the times the editor became ready. */
  ready: number;
  /** The page's Markdown, for the headings until the editor is there. */
  body: BodyStore;
}

export const HeadingRail = memo(function HeadingRail({ root, editor, ready, body }: Props) {
  const read = useMemo(() => entriesOf(editor), [editor]);
  const headings = usePageRead(root, read, () => entriesInText(body.get()), same, ready);
  return headings.length < FEWEST ? null : <Rail headings={headings} root={root} editor={editor} />;
});

/** The room beside the text, in px: what the list can be wide there. */
function useRoom(rail: RefObject<HTMLElement | null>): number {
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const main = rail.current?.closest<HTMLElement>(".kasten-page-main");
    const column = main?.querySelector<HTMLElement>(":scope > .kasten-page-body");
    if (!column || !main) return;
    const measure = () => {
      const { right } = column.getBoundingClientRect();
      const edge = main.getBoundingClientRect().left + main.clientLeft + main.clientWidth;
      setRoom(Math.floor(edge - (right - parseFloat(getComputedStyle(column).paddingRight || "0")) - 2 * AIR));
    };
    measure();
    const watcher = new ResizeObserver(atOnce(measure));
    watcher.observe(main);
    watcher.observe(column);
    return () => watcher.disconnect();
  }, [rail]);
  return room;
}

function Rail({ headings, root, editor }: { headings: Entry[]; root: Root; editor: Editor }) {
  const [current, going] = useHeadingInView(root, headings);
  const box = useRef<HTMLElement>(null);
  const room = useRoom(box);
  const beside = room >= NARROWEST;
  const { stays, stay } = useStays();
  /** Opened over the text, where there is no room beside it. */
  const [over, setOver] = useState(false);
  const open = beside ? stays : over;
  const id = useId();
  /** What has the keyboard after the list opened or closed: it was done from here. */
  const [next, setNext] = useState<"list" | "lines" | null>(null);

  const turn = useCallback(
    (to: boolean) => {
      if (beside) stay(to);
      else setOver(to);
    },
    [beside, stay],
  );
  const close = useCallback(() => {
    setNext("lines");
    turn(false);
  }, [turn]);

  // With room again, or none any more, it is as it was chosen for that.
  useEffect(() => {
    setOver(false);
  }, [beside]);
  useEffect(() => {
    if (!next) return;
    setNext(null);
    box.current?.querySelector<HTMLElement>(next === "list" ? "ol button[tabindex='0']" : ".kasten-headings-lines")?.focus({ preventScroll: true });
  }, [next]);
  // Over the text it goes with a press beside it.
  useEffect(() => {
    if (beside || !over) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOver(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [beside, over]);

  const go = (at: number) => {
    const h = headings[at]!;
    going(at);
    if (!beside) setOver(false);
    // The editor opens what hides the heading (a fold, a toggle), scrolls to it and takes the caret there.
    if (editor?.current?.showHeading?.(h.text, h.nth, true)) return;
    drawnEntries(headings, root.current)[at]?.scrollIntoView({ behavior: scrollMotion(), block: "start" });
  };
  const top = Math.min(...headings.map((h) => h.level));
  return (
    <nav ref={box} className="kasten-headings" aria-label="Headings" data-over={open && !beside ? "" : undefined}>
      {open ? (
        <List id={id} headings={headings} top={top} current={current} width={beside ? Math.min(room, WIDEST) : WIDEST} onGo={go} onClose={close} />
      ) : (
        <button
          type="button"
          className="kasten-headings-lines"
          aria-label="Headings"
          title="Headings"
          aria-expanded={false}
          onClick={() => {
            setNext("list");
            turn(true);
          }}
        >
          {linesOf(headings, current).map(({ at, here }) => (
            <span key={at} data-depth={headings[at]!.level - top} data-here={here ? "" : undefined} />
          ))}
        </button>
      )}
    </nav>
  );
}

/** The headings that have a line, and the line the page is at: that of the last one drawn before the heading being read. */
export function linesOf(headings: readonly Entry[], current: number): { at: number; here: boolean }[] {
  const all = headings.map((_, at) => at);
  const step = Math.max(1, Math.ceil(all.length / MOST_LINES));
  const drawn = all.filter((at) => at % step === 0);
  const here = drawn.findLast((at) => at <= Math.max(current, 0));
  return drawn.map((at) => ({ at, here: at === here }));
}

interface ListProps {
  id: string;
  headings: readonly Entry[];
  top: number;
  current: number;
  width: number;
  onGo(at: number): void;
  onClose(): void;
}

function List({ id, headings, top, current, width, onGo, onClose }: ListProps) {
  const list = useRef<HTMLOListElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const stop = Math.min(focused ?? Math.max(current, 0), headings.length - 1);
  // A long list goes along with the page.
  useEffect(() => {
    list.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      return onClose();
    }
    const last = headings.length - 1;
    const to = { ArrowDown: stop + 1, ArrowUp: stop - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    list.current?.querySelectorAll("button")[Math.max(0, Math.min(to, last))]?.focus();
  };
  return (
    <div id={id} className="kasten-headings-list" style={{ width }} onKeyDown={onKeyDown}>
      <IconButton icon="close" label="Close the headings" size="sm" className="kasten-headings-close" onClick={onClose} />
      <ol ref={list} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(null)}>
        {headings.map((h, at) => (
          <li key={at}>
            <button
              type="button"
              style={{ "--depth": h.level - top } as CSSProperties}
              title={h.text}
              tabIndex={at === stop ? 0 : -1}
              aria-current={at === current ? "location" : undefined}
              onFocus={() => setFocused(at)}
              onClick={() => onGo(at)}
            >
              {h.text}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
