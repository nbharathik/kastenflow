// Opens the gallery over the window. Mounted on demand: its code, and the
// drawings, load with the first one that opens.

import { createRoot } from "react-dom/client";

import type { AuthorBackend } from "../author/backend";
import { BlockGallery } from "./BlockGallery";
import { smartSource } from "./smart-source";
import { gallerySources, type GalleryEntry, type GalleryItem, type GalleryTarget } from "./sources";

export interface GalleryOptions {
  target?: GalleryTarget;
  /** The dialog's title; "Add a block" from a page, else "New smart page". */
  title?: string;
  /** Only these kinds of items. */
  kinds?: readonly GalleryItem["kind"][];
  /** What Enter does, when it is neither adding to a page nor making one. */
  verb?: string;
  /** Takes the pick instead of the item's own `run`. */
  onPick?(entry: GalleryEntry): void;
  /** Called once when the gallery closes, before a pick is acted on. */
  onClose?(): void;
  backend?: AuthorBackend;
}

const SMART = smartSource();

/** Opens the gallery; returns how to close it from outside. */
export function openGallery(options: GalleryOptions = {}): () => void {
  const { target = {}, onPick, onClose, backend } = options;
  const inPage = target.insert !== undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    onClose?.();
    // Unmounted after the current event, so the click that closed it finishes first.
    setTimeout(() => {
      root.unmount();
      host.remove();
    }, 0);
  };
  root.render(
    <BlockGallery
      title={options.title ?? (inPage ? "Add a block" : "New smart page")}
      target={target}
      sources={[backend ? smartSource(backend) : SMART, ...gallerySources()]}
      kinds={options.kinds}
      verb={options.verb ?? (inPage ? "Add to this page" : "Make the page")}
      onPick={onPick}
      onClose={close}
    />,
  );
  return close;
}
