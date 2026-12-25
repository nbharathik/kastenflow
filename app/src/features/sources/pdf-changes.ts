// Readers that have a PDF open hear of it when its file may have changed on
// disk (events.ts), also while their tab is hidden.

const open = new Map<string, Set<() => void>>();

/** Calls `run` when the PDF at `path` may have changed; returns how to stop. */
export function onPdfChange(path: string, run: () => void): () => void {
  const all = open.get(path) ?? new Set();
  open.set(path, all.add(run));
  return () => {
    all.delete(run);
    if (all.size === 0 && open.get(path) === all) open.delete(path);
  };
}

export function pdfChanged(path: string): void {
  for (const run of [...(open.get(path) ?? [])]) run();
}

export const openPdfs = (): string[] => [...open.keys()];
