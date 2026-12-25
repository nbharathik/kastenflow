// Keeping pictures from the web: each is fetched into the vault once a person
// asked for it, and its address in the page becomes the link to the file. All
// that were asked for in one press change in one step, so one undo gives the
// addresses back. Until then the page's text stays as it is.

import { closeHistory } from "@milkdown/kit/prose/history";
import type { EditorView } from "@milkdown/kit/prose/view";

import { said } from "../../../../lib/said";
import type { FileProvider } from "../files";
import { webAddress } from "./address";

/** Fetched at the same time, so that a page with many is quick and no site is flooded. */
const AT_ONCE = 3;

interface Card {
  address: string;
  draw(): void;
}

/** What the cards of one page share: which there are, and what is on its way. */
export class WebPictures {
  private readonly cards = new Set<Card>();
  private readonly busy = new Set<string>();
  private told = false;

  constructor(private readonly view: EditorView) {}

  add(card: Card): void {
    this.cards.add(card);
    this.tell();
  }

  remove(card: Card): void {
    this.cards.delete(card);
    this.tell();
  }

  /** The addresses of all pictures of the page that are still on the web. */
  addresses(): string[] {
    return [...new Set([...this.cards].map((card) => card.address))];
  }

  isBusy(address: string): boolean {
    return this.busy.has(address);
  }

  /** Fetches the pictures at `asked` and links them. Those that cannot be had stay cards, and a notice says why. */
  async keep(asked: readonly string[], files: FileProvider): Promise<void> {
    const wanted = asked.filter((address) => !this.busy.has(address));
    if (!files.keepWeb || wanted.length === 0) return;
    for (const address of wanted) this.busy.add(address);
    this.tell();
    const links = new Map<string, string>();
    const failed: string[] = [];
    let why: unknown;
    const left = [...wanted];
    const worker = async () => {
      for (let address = left.shift(); address !== undefined; address = left.shift()) {
        try {
          links.set(address, await files.keepWeb!(address));
        } catch (err) {
          failed.push(address);
          why ??= err;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, wanted.length) }, worker));
    for (const address of wanted) this.busy.delete(address);
    const linked = this.link(links);
    this.tell();
    if (!linked) said("The page was closed or changed before its picture was there. Press “Keep this picture” in it again")(null);
    else if (failed.length > 0) said(failed.length === 1 ? "Could not keep the picture" : `Could not keep ${failed.length} pictures`, () => this.keep(failed, files))(why);
  }

  /** Whether the page is still there to take the links. A picture taken out of it meanwhile stays out. */
  private link(links: ReadonlyMap<string, string>): boolean {
    if (links.size === 0) return true;
    const { view } = this;
    if (view.isDestroyed || !view.editable) return false;
    const tr = view.state.tr;
    view.state.doc.descendants((node, pos) => {
      const src: unknown = node.attrs.src;
      const link = typeof src === "string" ? links.get(webAddress(src) ?? "") : undefined;
      if (link) tr.setNodeAttribute(pos, "src", link);
    });
    if (tr.docChanged) view.dispatch(closeHistory(tr));
    return true;
  }

  /** Draws the cards again, once for all that changed in this step. */
  private tell(): void {
    if (this.told) return;
    this.told = true;
    queueMicrotask(() => {
      this.told = false;
      for (const card of this.cards) card.draw();
    });
  }
}

const pages = new WeakMap<EditorView, WebPictures>();

export function webPicturesOf(view: EditorView): WebPictures {
  const now = pages.get(view) ?? new WebPictures(view);
  pages.set(view, now);
  return now;
}
