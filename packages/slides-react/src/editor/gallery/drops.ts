// The slide as a place to drop on: an image dragged out of the drawer lands
// where it is let go, or fills an empty slot of the layout if it is let go over
// one, and so do pictures dragged in from the computer, which are kept first.
// Blocks and words dragged out of a page beside the deck are taken by `from-page/`.

import { type DragEvent, type RefObject, useCallback, useRef } from "react";

import { insertImageFiles } from "../commands/insert.ts";
import { useBlockDrops } from "../from-page/drop.ts";
import { insertComposite } from "../insert-composite.ts";
import type { EditorSession } from "../session/session.ts";
import { droppedImage, hasFileDrag, hasImageDrag, pictureFiles } from "./drag.ts";
import { droppedLink, hasLinkDrag } from "./link-drop.ts";
import { slotUnder } from "./pictures.ts";
import { insertImage } from "./place.ts";
import "./gallery.css";

/** What the slide's stage listens for while something is dragged over it. */
export interface DropHandlers {
  onDragOver(event: DragEvent<HTMLElement>): void;
  onDragLeave(event: DragEvent<HTMLElement>): void;
  onDrop(event: DragEvent<HTMLElement>): void;
}

/** Handlers for the slide's page: `page` is the element the slide is drawn in, `zoom` how much it is scaled. */
export function useImageDrops(session: EditorSession, page: RefObject<HTMLElement | null>, zoom: RefObject<number>): DropHandlers {
  const hot = useRef<Element | null>(null);

  /** Shows where a drop would go: the slot it would fill, or the slide. */
  const mark = useCallback(
    (target: Element | null) => {
      if (hot.current === target) return;
      hot.current?.classList.remove("ks-drop-hot");
      hot.current = target;
      target?.classList.add("ks-drop-hot");
    },
    [],
  );

  const blocks = useBlockDrops(session, page, zoom, mark);

  const point = useCallback(
    (event: DragEvent<HTMLElement>) => {
      const box = page.current?.getBoundingClientRect();
      const scale = zoom.current || 1;
      return { x: box ? (event.clientX - box.left) / scale : 0, y: box ? (event.clientY - box.top) / scale : 0 };
    },
    [page, zoom],
  );

  const onDragOver = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (blocks.over(event)) return;
      const image = hasImageDrag(event);
      if (!image && !hasFileDrag(event) && !hasLinkDrag(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      const slot = image || hasFileDrag(event) ? slotUnder(session, point(event), zoom.current || 1) : undefined;
      mark((slot && page.current?.querySelector(`[data-el="${slot.id}"]`)) || page.current);
    },
    [session, page, zoom, point, mark, blocks],
  );

  const onDragLeave = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (!(event.relatedTarget instanceof Node) || !page.current?.contains(event.relatedTarget)) blocks.leave();
    },
    [page, blocks],
  );

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      blocks.leave();
      if (blocks.drop(event)) return;
      const dragged = droppedImage(event);
      const files = pictureFiles(event.dataTransfer?.files ?? []);
      // A link let go on the slide is an embed there (a video's player for a video site).
      const link = !dragged && files.length === 0 ? droppedLink(event) : null;
      if (!dragged && files.length === 0 && link === null) return;
      event.preventDefault();
      const at = point(event);
      if (link !== null) {
        insertComposite(session, "embed", { address: link }, at);
        return;
      }
      if (dragged) {
        void insertImage(session, dragged, at);
        return;
      }
      void insertImageFiles({ session }, files, { source: "file", at });
    },
    [session, point, blocks],
  );

  return { onDragOver, onDragLeave, onDrop };
}

/**
 * Handlers for the grey round the slide: a picture or a link let go there goes on the slide where there is a good place for it, instead of
 * being opened by the browser in place of the app. What the slide itself has taken is left alone.
 */
export function useAsideDrops(session: EditorSession): Pick<DropHandlers, "onDragOver" | "onDrop"> {
  const onDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (event.defaultPrevented || !(hasImageDrag(event) || hasFileDrag(event) || hasLinkDrag(event))) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);
  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      const dragged = droppedImage(event);
      const files = pictureFiles(event.dataTransfer?.files ?? []);
      const link = !dragged && files.length === 0 ? droppedLink(event) : null;
      if (!dragged && files.length === 0 && link === null && !hasFileDrag(event)) return;
      event.preventDefault();
      if (dragged) void insertImage(session, dragged);
      else if (files.length > 0) void insertImageFiles({ session }, files, { source: "file" });
      else if (link !== null) insertComposite(session, "embed", { address: link });
    },
    [session],
  );
  return { onDragOver, onDrop };
}
