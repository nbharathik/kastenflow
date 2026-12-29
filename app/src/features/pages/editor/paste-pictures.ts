// Pictures that come inside copied text as data, as a word processor or a
// notebook writes them. In the page's Markdown each would be one line of
// millions of characters, written and read again at every save, so they are
// kept with the vault like a pasted picture and the page links to them.
// Until its file is there a picture stays as it was pasted, so nothing is lost
// when it cannot be kept; and the page is written once all have settled, or now
// and then when that takes long (paste-meanwhile.ts).

import type { Ctx } from "@milkdown/kit/ctx";
import type { Slice } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { isImageFile } from "../../../lib/vault/assets";
import { filesOf, type FileProvider } from "./files";

/** Shorter ones (a dot, a small icon) stay in the text. */
const DATA_CHARS = 4_000;

interface Keeping {
  /** The pictures whose files are not there yet, and the links of those that are. */
  waiting: Set<string>;
  links: Map<string, string>;
  last: Promise<void>;
  listeners: Set<Listener>;
}

interface Listener {
  /** The first picture of a paste is being kept. */
  began?(): void;
  /** The last one is, or could not be. */
  settled?(): void;
}

const all = new WeakMap<EditorView, Keeping>();
function keepingIn(view: EditorView): Keeping {
  const now = all.get(view) ?? { waiting: new Set(), links: new Map(), last: Promise.resolve(), listeners: new Set() };
  all.set(view, now);
  return now;
}

/** Whether pictures pasted into this page are still being kept. */
export const picturesBusy = (view: EditorView): boolean => (all.get(view)?.waiting.size ?? 0) > 0;

/** Tells `listener` of the pictures pasted into `view`. */
export function onPictures(view: EditorView, listener: Listener): void {
  keepingIn(view).listeners.add(listener);
}

/** The pictures of `slice` that are kept as files: their addresses, which hold all of them. */
export function dataPictures(slice: Slice): string[] {
  const found = new Set<string>();
  slice.content.descendants((node) => {
    const src: unknown = node.attrs.src;
    if (typeof src === "string" && src.length > DATA_CHARS && /^data:image\//i.test(src)) found.add(src);
  });
  return [...found];
}

/** The picture a `data:` address holds, or null when it is of a kind the page shows no file of. */
export function pictureFile(address: string): File | null {
  const [, type = "", base64] = /^data:([^;,]+)[^,]*?(;base64)?,/i.exec(address.slice(0, 200)) ?? [];
  const kind = { name: "", type: type.toLowerCase() };
  if (!isImageFile(kind)) return null;
  const data = address.slice(address.indexOf(",") + 1);
  try {
    const bytes = base64 ? Uint8Array.from(atob(data), (char) => char.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(data));
    return new File([bytes], `image.${kind.type.slice("image/".length).replace(/\W.*/, "")}`, { type: kind.type });
  } catch {
    return null;
  }
}

/** Gives the pictures that have a file by now their link. Not a step of the history: undo takes back the paste, not this. */
export function linkPictures(view: EditorView): void {
  const { links, waiting } = keepingIn(view);
  if (links.size === 0 || view.isDestroyed) return;
  const tr = view.state.tr;
  view.state.doc.descendants((node, pos) => {
    const link = links.get(String(node.attrs.src ?? ""));
    if (link) tr.setNodeAttribute(pos, "src", link);
  });
  if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false));
  if (waiting.size === 0) links.clear();
}

/** Keeps one picture after the other: ten at once would all be in memory twice. */
function keep(view: EditorView, provider: FileProvider, address: string): void {
  const now = keepingIn(view);
  if (now.waiting.has(address)) return;
  now.waiting.add(address);
  if (now.waiting.size === 1) for (const { began } of now.listeners) began?.();
  now.last = now.last.then(async () => {
    const file = pictureFile(address);
    // Why it could not be kept has been said; it stays in the page as it was pasted.
    const link = file && (await provider.save(file).catch(() => null));
    if (link) now.links.set(address, link);
    now.waiting.delete(address);
    if (view.isDestroyed) return;
    if (now.waiting.size === 0) for (const { settled } of now.listeners) settled?.();
  });
}

export const pastePictures = $prose(
  (ctx: Ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_PASTE_PICTURES"),
      props: {
        transformPasted(slice, view) {
          const provider = view.editable ? filesOf(ctx) : null;
          if (provider) for (const address of dataPictures(slice)) keep(view, provider, address);
          return slice;
        },
      },
    }),
);
