// Sources that changed on disk (another tool, a sync), so an open reader
// and the Highlights view read them again, and the highlights kept beside
// saved pages. Called with every batch of changed vault paths.

import { openPdfs, pdfChanged } from "./pdf-changes";
import { useSources } from "./store";

export function sourceFilesChanged(paths: string[]): void {
  const { highlights, pages, load, loadList, loadPages } = useSources.getState();
  // Only once something has asked for them.
  if (pages && paths.some((p) => !p.startsWith("sources/") && /\.highlights\.json$/i.test(p))) void loadPages();
  const touched = paths.filter((p) => p.startsWith("sources/") && /\.(pdf|highlights\.json)$/i.test(p));
  if (touched.length === 0) return;
  const sources = new Set(touched.map((path) => path.replace(/\.highlights\.json$/i, ".pdf")));
  for (const source of sources) if (highlights[source]) void load(source);
  for (const path of touched) if (/\.pdf$/i.test(path)) pdfChanged(path);
  void loadList();
}

/** Something changed and nobody can say what (a sleep, a burst too big to follow): the PDFs that are open are looked at again. */
export function openSourcesAgain(): void {
  for (const path of openPdfs()) {
    void useSources.getState().load(path);
    pdfChanged(path);
  }
}
