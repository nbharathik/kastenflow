// The bar at the foot of a page for the links picked in it: the same one as
// in every list of pages (features/pick). "Put in a view" gets to know here
// which lines of which page the view takes the place of.

import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { NoteMeta } from "../../../../lib/vault/types";
import { PagesBar } from "../../../pick/PagesBar";
import { PutPlace } from "../../../pick/put-place";
import { usePageActions } from "../../../pick/use-page-actions";
import { useWorkspace } from "../../../workspace/store";
import { noteAt } from "../../../workspace/tree";
import { pickLines, type PickLine } from "./lines";
import type { Wanted } from "./PickMount";
import { letGo, pageOf, pickedLines, tickOnly, watchPicks } from "./plugin";

const same = (a: readonly PickLine[], b: readonly PickLine[]) => a.length === b.length && a.every((line, i) => line.pos === b[i]!.pos && line.value === b[i]!.value);

export function PickedLinks({ ctx, view, pageKey, wanted }: { ctx: Ctx; view: EditorView; pageKey?: string; wanted: Wanted | null }) {
  const [lines, setLines] = useState(() => pickedLines(view.state));
  const notes = useWorkspace((s) => s.notes);
  const asked = usePageActions();
  const { ask } = asked;

  useEffect(() => {
    const look = () => {
      const now = pickedLines(view.state);
      setLines((was) => (same(was, now) ? was : now));
    };
    look();
    return watchPicks(view, look);
  }, [view]);

  /** The pages of `these` lines, each once. */
  const pagesOf = useCallback(
    (these: readonly PickLine[]): NoteMeta[] => {
      const found = these.map((line) => pageOf(ctx, line)).map((path) => (path === null ? undefined : noteAt(notes, path)));
      return [...new Set(found)].filter((note): note is NoteMeta => note !== undefined);
    },
    [ctx, notes],
  );
  const rows = useMemo(() => pagesOf(lines), [pagesOf, lines]);
  const all = () => pickLines(view.state.doc).filter((line) => pageOf(ctx, line) !== null);
  const total = useMemo(() => (lines.length > 0 ? pagesOf(pickLines(view.state.doc)).length : 0), [pagesOf, lines, view]);

  // Each time it is asked for once, also when the page came back from behind another tab.
  const done = useRef<Wanted | null>(null);
  useEffect(() => {
    if (!wanted || done.current === wanted || rows.length === 0) return;
    done.current = wanted;
    ask(wanted.what);
  }, [wanted, rows.length, ask]);

  const clear = useCallback(() => {
    letGo(view);
    view.focus();
  }, [view]);
  const place = useMemo(() => {
    const page = notes.find((note) => note.id === pageKey || note.path === pageKey);
    return { view, path: page?.path ?? null, lines: () => pickedLines(view.state), pageOf: (line: PickLine) => pageOf(ctx, line) };
  }, [ctx, view, notes, pageKey]);

  const main = view.dom.closest(".kasten-page-main");
  if (!main) return null;
  return createPortal(
    <PutPlace.Provider value={place}>
      <PagesBar rows={rows} total={total} onPickAll={() => tickOnly(view, all())} onClear={clear} noun="page" place="foot" asked={asked} />
    </PutPlace.Provider>,
    main,
  );
}
