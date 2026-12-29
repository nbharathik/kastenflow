// "Continue reading" on Home: up to three PDFs and pages kept from the web
// that are being read, the last one first, each opening where it was left. A
// PDF is being read from its second page until its last; a kept page while its
// reading state says so. Nothing shows when there is none.

import { useEffect, useMemo, useState } from "react";

import type { NoteMeta, SourceInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { readingOf } from "../inbox/queue";
import { titleOf } from "../workspace/names";
import { howFrom, useWorkspace } from "../workspace/store";
import { recentPlaces } from "./reader/reading-place";
import { useSources } from "./store";

import "./continue-reading.css";

const MOST = 3;

export interface BeingRead {
  path: string;
  title: string;
  kind: "pdf" | "page";
  at: number;
  /** For a PDF: how far, when its number of pages is known. */
  page?: number;
  pages?: number;
}

/** What is being read, the last one first. */
export function beingRead(places: ReturnType<typeof recentPlaces>, sources: readonly SourceInfo[], notes: readonly NoteMeta[]): BeingRead[] {
  const titles = new Map(sources.map((s) => [s.path, s.title]));
  const pdfs = places.flatMap(({ path, page, pages, at }): BeingRead[] => (titles.has(path) && page > 1 && (pages === 0 || page < pages) ? [{ path, title: titles.get(path)!, kind: "pdf", at, page, pages }] : []));
  const pages = notes.flatMap((n): BeingRead[] => (readingOf(n) === "Reading" ? [{ path: n.path, title: titleOf(n), kind: "page", at: n.modified }] : []));
  return [...pdfs, ...pages].sort((a, b) => b.at - a.at).slice(0, MOST);
}

export function ContinueReading() {
  const list = useSources((s) => s.list);
  const notes = useWorkspace((s) => s.notes);
  // Read as Home opens, and again when it comes back into view: a PDF is read elsewhere.
  const [places, setPlaces] = useState(recentPlaces);
  useEffect(() => {
    setPlaces(recentPlaces());
  }, []);
  const known = places.length > 0;
  useEffect(() => {
    if (known && useSources.getState().list === null) void useSources.getState().loadList();
  }, [known]);
  const reading = useMemo(() => beingRead(places, list ?? [], notes), [places, list, notes]);
  if (reading.length === 0) return null;
  return (
    <section className="kasten-reading" aria-labelledby="kasten-reading-title">
      <h2 id="kasten-reading-title">Continue reading</h2>
      <ul>
        {reading.map((r) => (
          <li key={r.path}>
            <button type="button" title={r.title} onClick={(event) => useWorkspace.getState().openPath(r.path, howFrom(event))}>
              <Icon name={r.kind === "pdf" ? "book" : "globe"} className="size-4" />
              <span className="kasten-reading-title">{r.title}</span>
              <span className="kasten-reading-where">{r.kind === "page" ? "Saved page" : r.pages ? `Page ${r.page} of ${r.pages}` : `Page ${r.page}`}</span>
              {r.pages ? <progress max={r.pages} value={r.page} aria-hidden="true" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
