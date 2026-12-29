// The room a picture takes on a page is kept while it loads, so that the text
// below it does not jump: a picture seen before has the size it had then. The
// first time nobody knows its size, as the page's file does not say it.

const KEY = "kasten.picture.sizes";
const MOST = 500;

/** Width and height of the pictures seen, by the link the page has; the latest last. */
type Size = [width: number, height: number];
let sizes: Map<string, Size> | null = null;

function known(): Map<string, Size> {
  if (sizes) return sizes;
  try {
    sizes = new Map(JSON.parse(localStorage.getItem(KEY) ?? "[]") as [string, Size][]);
  } catch {
    sizes = new Map();
  }
  return sizes;
}

function learn(src: string, width: number, height: number): void {
  // A picture written into the page itself is there at once.
  if (!width || !height || src.startsWith("data:")) return;
  const all = known();
  const was = all.get(src);
  if (was?.[0] === width && was[1] === height) return;
  all.delete(src);
  all.set(src, [width, height]);
  while (all.size > MOST) all.delete(all.keys().next().value!);
  try {
    localStorage.setItem(KEY, JSON.stringify([...all]));
  } catch {
    // Kept for this window only.
  }
}

/** Gives the picture in `dom` the room it will take, until it is there or fails. */
export function keepRoom(dom: HTMLElement, src: string, ratio: number): void {
  const image = dom.querySelector<HTMLImageElement>("img");
  if (!image) return;
  const free = () => {
    image.style.width = "";
    image.style.aspectRatio = "";
  };
  image.addEventListener("load", () => {
    free();
    learn(src, image.naturalWidth, image.naturalHeight);
  });
  image.addEventListener("error", free);
  const size = known().get(src);
  if (!size || (image.complete && image.naturalWidth > 0)) return;
  // The page's width limits it, as it does the picture (`max-width`); a size set by hand changes the height alone.
  image.style.width = `${size[0]}px`;
  image.style.aspectRatio = `${size[0]} / ${size[1] * (ratio > 0 ? ratio : 1)}`;
}
