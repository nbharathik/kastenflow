// Pages are drawn one after another, the nearest to what is read first: the
// drawing runs on the window's thread, and many at once would hold up the
// scroll. Pictures of pages just left are kept for a while, so turning back
// shows them at once.

import type { PDFDocumentProxy } from "pdfjs-dist";

export interface Drawing {
  promise: Promise<unknown>;
  cancel(): void;
}

interface Job {
  start(): Drawing;
  /** Smaller is sooner; asked again each time one is picked. */
  far(): number;
  done(): void;
  running: Drawing | null;
}

const AT_ONCE = 2;
const waiting = new Set<Job>();
const running = new Set<Job>();

function next(): void {
  while (running.size < AT_ONCE && waiting.size > 0) {
    let first: Job | null = null;
    let least = Infinity;
    for (const job of waiting) {
      const far = job.far();
      if (first === null || far < least) [first, least] = [job, far];
    }
    const job = first!;
    waiting.delete(job);
    running.add(job);
    const over = (drawn: boolean) => {
      if (!running.delete(job)) return;
      if (drawn) job.done();
      next();
    };
    try {
      job.running = job.start();
      // A page that cannot be drawn stays blank, and one cancelled by leaving it rejects.
      job.running.promise.then(
        () => over(true),
        () => over(false),
      );
    } catch {
      over(false);
    }
  }
}

/** Draws when it is its turn; the answer takes it back. */
export function draw(start: () => Drawing, far: () => number, done: () => void): () => void {
  const job: Job = { start, far, done, running: null };
  waiting.add(job);
  // After what was asked for in the same moment, so that the nearest of all goes first.
  queueMicrotask(next);
  return () => {
    waiting.delete(job);
    if (running.delete(job)) {
      job.running?.cancel();
      queueMicrotask(next);
    }
  };
}

/** The most pixels kept in pictures of pages that are out of view, for all readers together. */
const MOST_PIXELS = 36_000_000;

interface Kept {
  doc: PDFDocumentProxy;
  key: string;
  canvas: HTMLCanvasElement;
}
let kept: Kept[] = [];

/** Lets a picture go at once: some browsers hold on to its memory for as long as it has a size. */
function free(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Keeps the picture of a page that leaves the view. */
export function keepPicture(doc: PDFDocumentProxy, key: string, canvas: HTMLCanvasElement): void {
  kept.push({ doc, key, canvas });
  let pixels = kept.reduce((sum, k) => sum + k.canvas.width * k.canvas.height, 0);
  while (pixels > MOST_PIXELS && kept.length > 0) {
    const old = kept.shift()!;
    pixels -= old.canvas.width * old.canvas.height;
    free(old.canvas);
  }
}

/** Takes a kept picture back out, if it is still there. */
export function takePicture(doc: PDFDocumentProxy, key: string): HTMLCanvasElement | null {
  const at = kept.findIndex((k) => k.doc === doc && k.key === key);
  return at < 0 ? null : kept.splice(at, 1)[0]!.canvas;
}

/** Lets go of every picture of a PDF that was closed. */
export function forgetPictures(doc: PDFDocumentProxy): void {
  for (const k of kept) if (k.doc === doc) free(k.canvas);
  kept = kept.filter((k) => k.doc !== doc);
}

/** The most pixels one page is drawn with: browsers refuse larger pictures, and draw nothing. */
const MOST_ON_A_PAGE = 32_000_000;
const MOST_ON_A_SIDE = 16_000;

/** How many pixels are drawn for each on the page: the screen's own, less where the picture would be too large. */
export function densityOf(width: number, height: number, screen: number): number {
  return Math.max(0.1, Math.min(screen, 4, Math.sqrt(MOST_ON_A_PAGE / (width * height)), MOST_ON_A_SIDE / Math.max(width, height)));
}
