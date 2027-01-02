// HTML as a picture: the markup goes into an SVG `foreignObject`, the browser
// draws that SVG as an image, and the image is copied onto a canvas that is
// read back as PNG or JPEG. Used for the formulas PowerPoint gets as pictures, and
// by anything else that has to turn markup into pixels (a PNG or PDF of a slide).

/** No side of the picture is longer than this many pixels, whatever scale is asked for: browsers refuse bigger canvases. */
const MAX_SIDE = 8192;
/** Nor is it more than this many pixels in all. */
const MAX_PIXELS = 48_000_000;
/** How long the browser has to draw the SVG before it is given up on, in milliseconds. */
const PATIENCE = 20_000;

const SVG = "http://www.w3.org/2000/svg";

/** The pixels a picture of `width` x `height` units has at `scale`, kept within what a canvas can hold; null when there is nothing to draw. */
export function pixelsOf(width: number, height: number, scale: number): { w: number; h: number } | null {
  if (!(width > 0 && height > 0 && scale > 0) || ![width, height, scale].every(Number.isFinite)) return null;
  const limit = Math.min(1, MAX_SIDE / Math.max(width * scale, height * scale), Math.sqrt(MAX_PIXELS / (width * scale * height * scale)));
  const w = Math.max(1, Math.round(width * scale * limit));
  const h = Math.max(1, Math.round(height * scale * limit));
  return { w, h };
}

/** Has each picture in `root` drawn together with the markup round it. WebKit (Macs and Linux) otherwise draws a large one a moment later, and a drawing for a canvas is over by then. */
export function drawnTogether(root: Element): void {
  for (const picture of root.querySelectorAll("img")) picture.setAttribute("decoding", "sync");
}

/**
 * The SVG document that holds the markup: a `foreignObject` of `width` x
 * `height` units, at that size. The canvas makes it larger or smaller, never the
 * document: WebKit (Macs and Linux) leaves everything placed, turned or faded in
 * a `foreignObject` at its own size, whatever size the document is shown at. The
 * markup is parsed as HTML and written back as XML, since an SVG is XML and HTML
 * is not always well formed. `css` is put in the document itself: an SVG drawn as
 * an image loads nothing from outside, so fonts in it must be data URLs.
 */
export function svgDocument(html: string, css: string, width: number, height: number): string {
  const root = document.createElement("div");
  root.setAttribute("style", `width:${width}px;height:${height}px;margin:0;padding:0;overflow:hidden;background:transparent`);
  root.innerHTML = html;
  drawnTogether(root);
  const style = document.createElement("style");
  style.textContent = css;
  root.prepend(style);
  const inner = new XMLSerializer().serializeToString(root);
  return `<svg xmlns="${SVG}" width="${width}" height="${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${inner}</foreignObject></svg>`;
}

/** Loads a picture from an address; null when the browser cannot draw it or takes too long. */
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(null), PATIENCE);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    image.src = url;
  });
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return toFile(canvas, "image/png");
}

/** The canvas as a file of this kind; null when it cannot be read back. */
function toFile(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(resolve, type, quality);
    } catch {
      // A canvas the browser has marked as tainted refuses to be read: some WebKit builds do that to a drawing of an SVG with a foreignObject.
      resolve(null);
    }
  });
}

/** How a JPEG of a slide is made: as good as the eye asks of a page that fills a screen, and a fraction of a PNG's size. */
const JPEG_QUALITY = 0.94;

/** Draws `html` styled by `css`, `width` x `height` units at `scale` pixels to the unit, and gives it as a file of `type`; null when this browser cannot. */
async function draw(html: string, css: string, width: number, height: number, scale: number, type: "image/png" | "image/jpeg"): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  const size = pixelsOf(width, height, scale);
  if (!size) return null;
  const canvas = document.createElement("canvas");
  try {
    const svg = svgDocument(html, css, width, height);
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    if (!image) return null;
    canvas.width = size.w;
    canvas.height = size.h;
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (type === "image/jpeg") {
      // A JPEG has nothing to see through: what the slide leaves open is paper.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size.w, size.h);
    }
    context.drawImage(image, 0, 0, size.w, size.h);
    const blob = await toFile(canvas, type, type === "image/jpeg" ? JPEG_QUALITY : undefined);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  } finally {
    // The pixels are given back now, not when the browser next tidies up: a deck of a hundred slides would hold a hundred canvases until then.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Draws `html` styled by `css` into a transparent PNG, `width` x `height`
 * units drawn at `scale` pixels to the unit (a slide's 960 x 540 units at 3
 * come to 2880 x 1620 pixels). Resolves to the PNG's bytes, or to null when
 * this browser cannot make one (no canvas, an SVG it will not draw, a canvas it
 * will not let be read): a caller that gets null does without the picture.
 */
export function rasterize(html: string, css: string, width: number, height: number, scale: number): Promise<Uint8Array | null> {
  return draw(html, css, width, height, scale, "image/png");
}

/** The same as a JPEG on white, for a page of a PDF. */
export function rasterizeJpeg(html: string, css: string, width: number, height: number, scale: number): Promise<Uint8Array | null> {
  return draw(html, css, width, height, scale, "image/jpeg");
}
