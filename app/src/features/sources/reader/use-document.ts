// A PDF opened for reading, with its outline. It stays open while the tab is
// hidden: nothing more can be drawn from one that was closed, and coming back
// is not reading the file again. A PDF with a password asks for it here; the
// password stays in memory (pdf/load.ts).
//
// When its file changes on disk, the new one is opened beside the old one,
// which stays as it is until `take` puts the new one in its place, whole: at
// no moment are pages of both shown. A file that is half written, or gone,
// leaves the reader with what it has.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";

import { useKept } from "../../../lib/use-kept";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { openPdf } from "../pdf/load";
import { onPdfChange } from "../pdf-changes";
import { forgetPictures } from "./draw-queue";
import { readOutline, type OutlineItem } from "./pdf-text";
import type { PageSize } from "./page-layout";

export interface PasswordAsk {
  /** The one given before was not right. */
  wrong: boolean;
  give(password: string): void;
}

interface Shown {
  doc: PDFDocumentProxy | null;
  /** The first page's size, taken for every page that is not read yet. */
  first: PageSize | null;
  outline: readonly OutlineItem[];
  /** Counts the documents shown: what is drawn from one is never kept for the next. */
  edition: number;
}

export interface OpenDocument extends Shown {
  problem: string | null;
  asking: PasswordAsk | null;
  /** The file changed on disk and its new document is open: `take` shows it. */
  fresh: boolean;
  take(): void;
}

interface State extends Shown {
  problem: string | null;
  asking: PasswordAsk | null;
  next: Omit<Shown, "edition"> | null;
}

const OPENING: State = { doc: null, first: null, outline: [], edition: 0, problem: null, asking: null, next: null };
/** A program may write a file in pieces: one that does not open is tried once more after this. */
const AGAIN_MS = 1500;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What tells one file's bytes from another's. */
async function markOf(bytes: Uint8Array): Promise<string> {
  // Without it (a page that is not secure) every change counts as one.
  if (!globalThis.crypto?.subtle) return `${bytes.length} ${performance.now()}`;
  return `${bytes.length} ${new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice())).join(" ")}`;
}

function close(doc: PDFDocumentProxy): void {
  forgetPictures(doc);
  void doc.loadingTask.destroy();
}

async function firstSize(doc: PDFDocumentProxy): Promise<PageSize> {
  const { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { width, height };
}

export function useDocument(client: VaultClient | null, path: string): OpenDocument {
  const [state, setState] = useState<State>(OPENING);
  /** The documents the reader has had and not yet closed. */
  const held = useRef(new Set<PDFDocumentProxy>());
  useKept<(() => void) | null>(
    () => {
      if (!client) return null;
      const ended = new AbortController();
      const { signal } = ended;
      const say = (change: Partial<State>) => {
        if (!signal.aborted) setState((was) => ({ ...was, ...change }));
      };
      setState((was) => ({ ...OPENING, edition: was.edition + 1 }));
      const ask = (wrong: boolean) =>
        new Promise<string>((resolve) =>
          say({
            asking: {
              wrong,
              give(password) {
                say({ asking: null });
                resolve(password);
              },
            },
          }),
        );
      /** What the newest document was read from. */
      let mark = "";
      let shown = false;
      const start = async () => {
        const bytes = await client.readSource(path);
        mark = await markOf(bytes);
        const doc = await openPdf(bytes, { path, ask, signal });
        if (signal.aborted) return void doc.loadingTask.destroy();
        const first = await firstSize(doc);
        shown = true;
        say({ doc, first, asking: null, problem: null });
        say({ outline: await readOutline(doc) });
      };
      const readAgain = async () => {
        const bytes = await client.readSource(path);
        const now = await markOf(bytes);
        if (signal.aborted || now === mark) return;
        const doc = await openPdf(bytes, { path, signal });
        try {
          const next = { doc, first: await firstSize(doc), outline: await readOutline(doc) };
          mark = now;
          say({ next });
        } catch (err) {
          close(doc);
          throw err;
        }
      };
      const opened = () => start().catch((err: unknown) => say({ problem: message(err), asking: null }));
      const changed = async () => {
        if (signal.aborted) return;
        // One that could not be opened may be whole now.
        if (!shown) return opened();
        try {
          await readAgain();
        } catch {
          // Perhaps only half of it was there.
          await new Promise((done) => setTimeout(done, AGAIN_MS));
          if (signal.aborted) return;
          await readAgain().catch((err: unknown) => {
            if (!signal.aborted) useWorkspace.getState().toast(`The file of this PDF changed and cannot be opened: ${message(err)}. You are reading it as it was.`, "failed");
          });
        }
      };
      // One after another; changes that come while one is looked at are looked at once.
      let work = opened();
      let waiting = false;
      const stop = onPdfChange(path, () => {
        if (waiting) return;
        waiting = true;
        work = work.then(() => {
          waiting = false;
          return changed();
        });
      });
      return () => {
        // Closes every document that was opened here.
        ended.abort();
        stop();
        held.current.forEach(close);
        held.current.clear();
      };
    },
    (end) => end?.(),
    [client, path],
  );

  const take = useCallback(() => setState((was) => (was.next ? { ...was, ...was.next, edition: was.edition + 1, problem: null, next: null } : was)), []);
  // A document that gave way is closed once nothing is drawn from it any more.
  const { doc, next } = state;
  useEffect(() => {
    const now = new Set([doc, next?.doc].filter((one) => one != null));
    for (const old of held.current) if (!now.has(old)) close(old);
    held.current = now;
  }, [doc, next]);
  return { ...state, fresh: next !== null, take };
}
