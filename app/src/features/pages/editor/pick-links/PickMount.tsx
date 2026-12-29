// Stands beside a page's editor and waits for links to be picked in it
// (plugin.ts). The bar for them, and all it can do, loads with the first pick.

import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";
import { lazy, Suspense, useEffect, useState } from "react";

import { onPickAsk, pickedLines, tickOnly, watchPicks } from "./plugin";

const PickedLinks = lazy(() => import("./PickedLinks").then((m) => ({ default: m.PickedLinks })));

/** What the bar is to open: a new object for each time it is asked. */
export interface Wanted {
  what: "all" | "view";
}

/** `pageKey` says which page this is: its id, or its path. */
export function PickMount({ ctx, view, pageKey }: { ctx: Ctx; view: EditorView; pageKey?: string }) {
  // Once the bar was there it stays, to leave softly and to come at once the next time.
  const [used, setUsed] = useState(false);
  const [wanted, setWanted] = useState<Wanted | null>(null);
  useEffect(() => {
    const look = () => pickedLines(view.state).length > 0 && setUsed(true);
    look();
    return watchPicks(view, look);
  }, [view]);
  useEffect(() => {
    onPickAsk(view, (what, lines) => {
      if (what === "view") tickOnly(view, lines);
      setWanted({ what });
    });
    return () => onPickAsk(view, null);
  }, [view]);
  if (!used) return null;
  return (
    <Suspense fallback={null}>
      <PickedLinks ctx={ctx} view={view} pageKey={pageKey} wanted={wanted} />
    </Suspense>
  );
}
