// A PDF opened for reading, with its outline. It stays open while the tab is
// hidden: nothing more can be drawn from one that was closed, and coming back
// is not reading the file again. A PDF with a password asks for it here; the
// password stays in memory (pdf/load.ts).

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useState } from "react";

import { useKept } from "../../../lib/use-kept";
import type { VaultClient } from "../../../lib/vault/types";
import { openPdf } from "../pdf/load";
import { forgetPictures } from "./draw-queue";
import { readOutline, type OutlineItem } from "./pdf-text";
import type { PageSize } from "./page-layout";

export interface PasswordAsk {
  /** The one given before was not right. */
  wrong: boolean;
  give(password: string): void;
}

export interface OpenDocument {
  doc: PDFDocumentProxy | null;
  /** The first page's size, taken for every page that is not read yet. */
  first: PageSize | null;
  outline: readonly OutlineItem[];
  problem: string | null;
  asking: PasswordAsk | null;
}

const OPENING: OpenDocument = { doc: null, first: null, outline: [], problem: null, asking: null };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function useDocument(client: VaultClient | null, path: string): OpenDocument {
  const [open, setOpen] = useState<OpenDocument>(OPENING);
  useKept<(() => void) | null>(
    () => {
      if (!client) return null;
      const ended = new AbortController();
      let opened: PDFDocumentProxy | null = null;
      const say = (change: Partial<OpenDocument>) => {
        if (!ended.signal.aborted) setOpen((was) => ({ ...was, ...change }));
      };
      setOpen(OPENING);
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
      client
        .readSource(path)
        .then((bytes) => openPdf(bytes, { path, ask, signal: ended.signal }))
        .then(async (doc) => {
          if (ended.signal.aborted) return void doc.loadingTask.destroy();
          opened = doc;
          const size = (await doc.getPage(1)).getViewport({ scale: 1 });
          say({ doc, first: { width: size.width, height: size.height }, asking: null });
          say({ outline: await readOutline(doc) });
        })
        .catch((err: unknown) => say({ problem: message(err), asking: null }));
      return () => {
        ended.abort();
        if (!opened) return;
        forgetPictures(opened);
        void opened.loadingTask.destroy();
      };
    },
    (close) => close?.(),
    [client, path],
  );
  return open;
}
