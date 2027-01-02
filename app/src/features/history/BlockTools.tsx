// "Copy this part" and "Put it back", beside the block of an earlier version
// that the pointer rests on. With the keyboard they are one stop after the
// bar: up and down go from block to block.

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { REST_MS } from "../../lib/motion";
import { copyOrSay } from "../../lib/said";
import { say } from "../../lib/say";
import { IconButton } from "../../ui/Button";
import { blocksOf } from "../changes/blocks";
import type { ReadHandle } from "../changes/ReadPage";
import type { PanelPage } from "../panel/page-edit";
import { useWorkspace } from "../workspace/store";
import { putBackPart } from "./put-back";

const LIST = "ul, ol";
const same = (text: string) => text.replace(/\r\n/g, "\n").trim();

/** The page's blocks as they are drawn, a list by its items. */
const drawnIn = ({ view }: ReadHandle): Element[] => [...view.dom.children].flatMap((el) => (el.matches(LIST) ? [...el.children] : [el]));

/** The block an element of the page stands in. */
function blockOf({ view, blockAt }: ReadHandle, target: Element): Element | null {
  let el: Element = target;
  if (el === view.dom || !view.dom.contains(el)) return null;
  while (el.parentElement !== view.dom && !(el.parentElement!.matches(LIST) && el.parentElement!.parentElement === view.dom)) el = el.parentElement!;
  return blockAt(el) ? el : null;
}

/** Which block of the text `then` an element shows: its number there, or -1. */
export function numberOf(handle: ReadHandle, then: string, el: Element): number {
  const text = same(handle.blockAt(el)?.text ?? "");
  const found = blocksOf(then).flatMap((block, i) => (same(block.src) === text ? [i] : []));
  if (found.length < 2) return found[0] ?? -1;
  // The same words more than once: the first drawn is the first written.
  const alike = drawnIn(handle).filter((one) => one.textContent === el.textContent);
  return found[alike.indexOf(el)] ?? -1;
}

interface BlockToolsProps {
  handle: ReadHandle;
  /** The text of the version that shows, and of the one before it when what went is drawn too. */
  then: string;
  before: string | null;
  page: PanelPage;
}

export function BlockTools({ handle, then, before, page }: BlockToolsProps) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Element | null>(null);
  const [hovered, setHovered] = useState(false);
  const { dom } = handle.view;

  useEffect(() => {
    const column = dom.closest(".kasten-page-column");
    if (!column) return;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const over = (event: Event) => {
      // On the tools themselves the block they are for stays.
      const block = blockOf(handle, event.target as Element);
      clearTimeout(rest);
      if (!block) return;
      rest = setTimeout(() => {
        setAt(block);
        setHovered(true);
      }, REST_MS);
    };
    const leave = () => {
      clearTimeout(rest);
      setHovered(false);
    };
    column.addEventListener("pointerover", over);
    column.addEventListener("pointerleave", leave);
    return () => {
      clearTimeout(rest);
      column.removeEventListener("pointerover", over);
      column.removeEventListener("pointerleave", leave);
    };
  }, [dom, handle]);

  // Beside its block, wherever that is by now.
  useEffect(() => {
    const el = box.current;
    const column = el?.offsetParent;
    if (!el || !column || !at?.isConnected) return;
    el.style.top = `${at.getBoundingClientRect().top - column.getBoundingClientRect().top}px`;
  });

  const go = useCallback(
    (by: 1 | -1) => {
      const blocks = drawnIn(handle);
      let to = at?.isConnected ? blocks.indexOf(at) + by : 0;
      // What stands between the blocks (a mark where something moved from) has no text of its own.
      while (blocks[to] && !handle.blockAt(blocks[to]!)) to += by;
      const next = blocks[to];
      if (!next) return;
      setAt(next);
      next.scrollIntoView({ block: "nearest" });
      say((next.textContent ?? "").trim().slice(0, 120));
    },
    [handle, at],
  );
  const onKeyDown = (event: KeyboardEvent) => {
    const by = event.altKey || event.ctrlKey || event.metaKey ? undefined : { ArrowDown: 1 as const, ArrowUp: -1 as const }[event.key];
    if (!by) return;
    event.preventDefault();
    go(by);
  };

  const text = at?.isConnected ? (handle.blockAt(at)?.text ?? null) : null;
  const copy = async () => {
    if (text !== null && (await copyOrSay(text, "this part"))) useWorkspace.getState().toast("Copied this part");
  };
  const putBack = () => {
    if (!at) return;
    for (const version of [then, before]) {
      const number = version === null ? -1 : numberOf(handle, version, at);
      if (number >= 0) return void putBackPart(page, version!, number);
    }
    useWorkspace.getState().toast("This part cannot be put back by itself. Copy it instead.");
  };
  return (
    <div ref={box} role="toolbar" aria-label="This part" aria-orientation="vertical" className="history-part" data-shown={(hovered && text !== null) || undefined} onKeyDown={onKeyDown} onFocus={() => at?.isConnected || go(1)}>
      <IconButton icon="copy" size="sm" label="Copy this part" onClick={() => void copy()} />
      <IconButton icon="restore" size="sm" label="Put back" title="Put this part back into the page" onClick={putBack} />
    </div>
  );
}
