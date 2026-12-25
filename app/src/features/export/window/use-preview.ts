// What the export will look like: the pages read as the export reads them, then drawn as its paper (or, for Markdown, its text). What was
// there stays until the next is ready. A long project shows its first pages; all of them are read when it is saved.

import { useEffect, useMemo, useState } from "react";

import type { VaultClient } from "../../../lib/vault/types";
import type { ExportChoices, ExportSet, Progress } from "../types";
import { chosen, written, type Pages } from "./choices";
import { readPages } from "./read";

/** The most pages the preview reads. */
export const FIRST = 12;

export type Drawn = { kind: "paper"; html: string } | { kind: "text"; text: string };

export interface Preview {
  drawn: Drawn | null;
  waiting: boolean;
  /** How far reading the pages is, while it is going on. */
  progress: Progress | null;
  problem: string | null;
  /** The pages as they were read; null while they are, and when the preview does not read them all. */
  set: ExportSet | null;
  missed: readonly string[];
  /** The preview shows only the first of the pages. */
  partial: boolean;
  again(): void;
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function draw(set: ExportSet, choices: ExportChoices, signal: AbortSignal): Promise<Drawn> {
  if (choices.format !== "markdown") {
    const { paperHtml } = await import("../print");
    return { kind: "paper", html: await paperHtml(set, choices) };
  }
  const { write } = await import("../markdown");
  const { files } = await write(set, choices, { signal });
  const texts = files.filter((file) => /\.md$/i.test(file.name)).map((file) => new TextDecoder().decode(file.bytes));
  return { kind: "text", text: texts.join("\n\n") };
}

export function usePreview(client: VaultClient | null, pages: Pages | null, choices: ExportChoices): Preview {
  const [turn, setTurn] = useState(0);
  const as = written(choices);
  const { theme } = as;
  const key = pages ? `${theme}|${turn}|${pages.list.map((p) => p.path).join("|")}` : "";
  const [read, setRead] = useState<{ key: string; set: ExportSet } | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<{ key: string; words: string } | null>(null);

  // The pages, read once for a theme (a diagram or a deck is drawn in it).
  useEffect(() => {
    if (!client || !pages) return;
    const stop = new AbortController();
    const { signal } = stop;
    const progress = (now: Progress) => void (!signal.aborted && setProgress(now));
    readPages(client, { title: pages.title, list: pages.list.slice(0, FIRST) }, theme, { signal, progress })
      .then((set) => !signal.aborted && setRead({ key, set }))
      .catch((err: unknown) => !signal.aborted && setProblem({ key, words: reason(err) }))
      .finally(() => !signal.aborted && setProgress(null));
    return () => stop.abort();
    // `key` stands for the pages and the theme.
  }, [client, key]);

  const set = read?.key === key ? read.set : null;
  const { format, paper, comments, facts } = as;
  const drawing = `${key}|${format}|${paper}|${comments}|${facts}`;
  const [shown, setShown] = useState<{ drawing: string; drawn: Drawn } | null>(null);
  useEffect(() => {
    if (!set) return;
    const stop = new AbortController();
    const wanted: ExportChoices = { format, theme, paper, comments, facts };
    draw(chosen(set, wanted), wanted, stop.signal).then(
      (drawn) => !stop.signal.aborted && setShown({ drawing, drawn }),
      (err: unknown) => !stop.signal.aborted && setProblem({ key: drawing, words: reason(err) }),
    );
    return () => stop.abort();
  }, [set, drawing, format, theme, paper, comments, facts]);

  const partial = (pages?.list.length ?? 0) > FIRST;
  const wrong = problem && (problem.key === key || problem.key === drawing) ? problem.words : null;
  return useMemo(
    () => ({
      drawn: shown?.drawn ?? null,
      waiting: key !== "" && shown?.drawing !== drawing && !wrong,
      progress,
      problem: wrong,
      set: partial ? null : set,
      missed: set?.missed ?? [],
      partial,
      again: () => setTurn((n) => n + 1),
    }),
    [shown, key, drawing, wrong, progress, partial, set],
  );
}
