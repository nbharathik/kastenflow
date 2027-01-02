// A picture shown by its name, as Obsidian writes one: `![[photo.png]]` on a
// line of its own, and `![[photo.png|300]]` for one 300 pixels wide. A name
// alone is a picture in the vault's assets/ folder, else one beside the page.
// The Markdown stays as it is.

import "./picture-embed.css";

import type { Ctx } from "@milkdown/kit/ctx";

import { filesOf } from "../files";
import { isDiagramTarget, parseWikiTarget } from "../links";
import { el } from "../ui/dom";
import { keepRoom } from "./image-room";

const PICTURE = /\.(?:png|jpe?g|gif|webp|svg|avif)$/i;
/** How wide the picture is, and perhaps how high, in pixels. */
const SIZE = /^(\d{1,4})(?:x\d{1,4})?$/;

/** Whether a link's target is a picture; the one beside a diagram is the diagram. */
export const isPictureTarget = (target: string): boolean => PICTURE.test(target) && !isDiagramTarget(target);

/** Where the picture may be, as links a page can have, the likeliest first. `/` is the vault's top. */
function placesOf(target: string): string[] {
  // A `%` in a name is no code.
  const name = target.replaceAll("%", "%25");
  return [name.includes("/") ? `/${name}` : `/assets/${name}`, name];
}

/** Puts the picture that `value` names into `box`, or a line that says there is none. `url` says where a link of
 * the page is loaded from. */
export function drawPicture(box: HTMLElement, value: string, url: (link: string) => string): void {
  const { title, alias } = parseWikiTarget(value);
  const width = Number(SIZE.exec(alias)?.[1] ?? 0);
  const places = placesOf(title);
  const image = el("img", "", { alt: (!width && alias) || title.replace(/^.*\//, "").replace(PICTURE, "") });
  if (width) image.width = width;
  box.replaceChildren(image);
  keepRoom(box, places[0]!, 1);
  // The room that is kept is as wide as the picture will be.
  if (width && image.style.width) image.style.width = `${width}px`;
  const next = () => {
    const place = places.shift();
    if (place !== undefined) image.src = url(place);
    else box.replaceChildren(el("p", "kasten-embed-note", { textContent: `No picture called “${title}”.` }));
  };
  image.addEventListener("error", next);
  next();
}

export class PictureEmbed {
  private shown: string | null = null;

  constructor(
    private readonly dom: HTMLElement,
    private readonly ctx: Ctx,
  ) {}

  /** A click on the picture is the page's: it picks the block, as with any picture. */
  owns(): boolean {
    return false;
  }

  render(value: string): void {
    const files = filesOf(this.ctx);
    if (!files || value === this.shown) return;
    this.shown = value;
    drawPicture(this.dom, value, (link) => files.url(link));
  }

  destroy(): void {
    this.shown = null;
    this.dom.replaceChildren();
  }
}
