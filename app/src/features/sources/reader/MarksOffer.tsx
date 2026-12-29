// Offers to copy the marks another app left in a PDF into its highlights: one
// calm line over the pages, once for each PDF. The PDF is never changed, and
// the copy can be undone.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

import type { NewHighlight } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { marksInFile, notAmong } from "../pdf/marks-from-file";
import { useSources } from "../store";
import { fileKey, keepAsked, wasAsked } from "./marks-asked";

import "./marks-offer.css";

/** The most the vault takes in one change; what is over is offered the next time the PDF opens. */
const MOST = 5000;

interface Props {
  doc: PDFDocumentProxy;
  source: string;
  /** Its own highlights are read: what is there already is not offered. */
  ready: boolean;
}

export function MarksOffer({ doc, source, ready }: Props) {
  const [offer, setOffer] = useState<{ key: string; marks: NewHighlight[] } | null>(null);
  const [copying, setCopying] = useState(false);
  /** The PDF whose marks were looked for, so that showing the tab again does not look again. */
  const looked = useRef<PDFDocumentProxy | null>(null);

  useEffect(() => {
    if (!ready || looked.current === doc) return;
    setOffer(null);
    const stop = new AbortController();
    const look = async () => {
      const key = await fileKey(doc);
      if (wasAsked(key)) return;
      const marks = await marksInFile(doc, useSources.getState().highlights[source] ?? [], stop.signal);
      if (stop.signal.aborted) return;
      looked.current = doc;
      if (marks.length > 0) setOffer({ key, marks: marks.slice(0, MOST) });
      else keepAsked(key);
    };
    // The PDF was closed or hidden meanwhile: it is looked at the next time.
    look().catch(() => {});
    return () => stop.abort();
  }, [doc, source, ready]);

  if (!offer) return null;
  const n = offer.marks.length;
  const copy = async () => {
    setCopying(true);
    const { highlights, addMany } = useSources.getState();
    // Some may have been marked here since.
    const marks = notAmong(offer.marks, highlights[source] ?? []);
    const kept = marks.length > 0 ? await addMany(source, marks) : 0;
    setCopying(false);
    // When it failed the line stays, to try once more; the store said why.
    if (kept > 0 || marks.length === 0) setOffer(null);
  };
  return (
    <div className="kasten-marks-offer" role="status">
      <span>
        This PDF has {n} {n === 1 ? "mark" : "marks"} from another app.
      </span>
      <Button size="sm" disabled={copying} onClick={() => void copy()}>
        {n === 1 ? "Copy it" : "Copy them"}
      </Button>
      <Button
        size="sm"
        tone="quiet"
        disabled={copying}
        onClick={() => {
          keepAsked(offer.key);
          setOffer(null);
        }}
      >
        Not now
      </Button>
    </div>
  );
}
