// "Keep this PDF" in a browser tab: an address that is plainly a PDF's is known
// at once, any other once the app has looked at it for a capture.

import { useCallback, useState } from "react";

import { looksLikePdf } from "./address";
import { useWebTitles } from "./titles";

export interface KeepPdf {
  /** The tab shows a PDF. */
  shown: boolean;
  busy: boolean;
  /** Keeps the PDF at `at`, else the one the tab shows. */
  keep(at?: string): Promise<void>;
}

export function useKeepPdf(url: string | undefined): KeepPdf {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const keep = useCallback(
    async (at?: string) => {
      const address = at ?? url;
      if (!address) return;
      // The bar offers the PDF from here on, should this try fail.
      if (at && url) setFound(url);
      setBusy(true);
      try {
        const { keepPdf } = await import("../sources/keep-pdf");
        await keepPdf(address, useWebTitles.getState().titles[address]);
      } finally {
        setBusy(false);
      }
    },
    [url],
  );
  return { shown: Boolean(url) && (looksLikePdf(url!) || found === url), busy, keep };
}
