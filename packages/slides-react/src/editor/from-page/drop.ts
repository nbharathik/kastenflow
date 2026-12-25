// Blocks of a page over the slide: the place they would take is marked, and they are put there when they are let go. They come two ways:
// by a drag of the browser's (words out of the page), and by the pointer, which the host tells of (a block dragged by its handle).

import { type DragEvent, type RefObject, useEffect, useMemo, useRef } from "react";

import type { BlockTarget, PageBlocks } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import { hasBlocks, readBlocks } from "./blocks.ts";
import { placeAt, putBlocks } from "./put.ts";
import "./from-page.css";

/** What the blocks of a drag of the browser's are taken for while they cannot be read yet. */
const WORDS = "words";

export interface BlockDrops {
  /** Whether the drag is one of blocks; it is then marked. */
  over(event: DragEvent<HTMLElement>): boolean;
  leave(): void;
  /** Whether blocks were let go; they are then put on the slide. */
  drop(event: DragEvent<HTMLElement>): boolean;
}

export function useBlockDrops(session: EditorSession, page: RefObject<HTMLElement | null>, zoom: RefObject<number>, mark: (target: Element | null) => void): BlockDrops {
  const free = useRef<HTMLDivElement | null>(null);

  const drops = useMemo(() => {
    const point = (x: number, y: number) => {
      const box = page.current?.getBoundingClientRect();
      const scale = zoom.current || 1;
      return { x: box ? (x - box.left) / scale : 0, y: box ? (y - box.top) / scale : 0 };
    };
    const leave = (): void => {
      free.current?.remove();
      free.current = null;
      mark(null);
    };
    const show = (markdown: string, x: number, y: number): void => {
      const scale = zoom.current || 1;
      const target = placeAt(session, markdown, point(x, y), scale);
      const slot = target?.slot ? page.current?.querySelector(`[data-el="${target.slot.id}"]`) : null;
      if (!target || slot || !page.current) {
        free.current?.remove();
        free.current = null;
        mark(slot ?? page.current);
        return;
      }
      mark(null);
      if (!free.current) {
        free.current = document.createElement("div");
        free.current.className = "ks-drop-place";
        free.current.setAttribute("aria-hidden", "true");
        page.current.append(free.current);
      }
      const { box } = target;
      Object.assign(free.current.style, { left: `${box.x * scale}px`, top: `${box.y * scale}px`, width: `${box.w * scale}px`, height: `${box.h * scale}px` });
    };
    const put = (blocks: PageBlocks, x: number, y: number): void => {
      putBlocks(session, blocks, point(x, y), zoom.current || 1).catch((error: unknown) => session.host.notify?.(error instanceof Error ? error.message : "That could not be put on the slide.", "failed"));
    };
    /** Whether the pointer is over the slide, and not over a panel or a dialog that covers it. */
    const onSlide = (x: number, y: number): boolean => {
      const box = page.current?.getBoundingClientRect();
      if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
      const top = typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null;
      return !top || page.current?.parentElement?.contains(top) === true;
    };
    const pointer: BlockTarget = {
      over(blocks, x, y) {
        if (!onSlide(x, y)) return false;
        show(blocks.markdown, x, y);
        return true;
      },
      leave,
      drop(blocks, x, y) {
        if (!onSlide(x, y)) return false;
        put(blocks, x, y);
        return true;
      },
    };
    const native: BlockDrops = {
      over(event) {
        if (!hasBlocks(event.dataTransfer)) return false;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        show(WORDS, event.clientX, event.clientY);
        return true;
      },
      leave,
      drop(event) {
        const blocks = readBlocks(event.dataTransfer);
        if (!blocks) return false;
        event.preventDefault();
        put(blocks, event.clientX, event.clientY);
        return true;
      },
    };
    return { pointer, native };
  }, [session, page, zoom, mark]);

  useEffect(() => {
    const stop = session.host.takeBlocks?.(drops.pointer);
    return () => {
      stop?.();
      drops.pointer.leave();
    };
  }, [session, drops]);

  return drops.native;
}
