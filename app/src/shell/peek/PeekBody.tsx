import { Suspense, useRef, type UIEvent } from "react";

import { LazyBoard } from "../../features/boards/canvas/LazyBoard";
import { BlankDay } from "../../features/journal/BlankDay";
import { journalDayOf, journalOf } from "../../features/journal/day-path";
import { usePeek } from "../../features/peek/store";
import { LazyNotePage } from "../../features/workspace/page/LazyNotePage";
import { PEEK_TAB, TabContext } from "../../features/workspace/pane-context";
import { openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { PdfReader } from "../lazy-views";
import { useKeysGoAlong } from "./use-peek";

/** What a peek shows: a page with all of its editor, a whiteboard or a PDF. */
export function PeekBody({ path, onScroll }: { path: string; onScroll: (event: UIEvent<HTMLElement>) => void }) {
  const client = useWorkspace((s) => s.client);
  const body = useRef<HTMLDivElement>(null);
  useKeysGoAlong(body, path);
  // A day picked on the calendar that nobody wrote in: made on writing.
  const day = journalDayOf(path);
  const blank = useWorkspace((s) => day !== null && !noteAt(s.notes, path));
  if (!client) return null;
  if (day && blank) {
    return (
      <div className="kasten-peek-body">
        <BlankDay day={day} project={journalOf(path)} onMade={(made) => made !== path && usePeek.getState().open(made, undefined, { along: true })} />
      </div>
    );
  }
  const view = openKind(path);
  return (
    <div ref={body} className="kasten-peek-body" data-scroll-root="" onScrollCapture={onScroll}>
      {view === "boards" ? (
        // Present and its menu go into the row above (PeekBar).
        <TabContext value={PEEK_TAB}>
          <LazyBoard key={path} path={path} />
        </TabContext>
      ) : view === "highlights" ? (
        <Suspense fallback={null}>
          <PdfReader key={path} path={path} />
        </Suspense>
      ) : (
        // Not keyed by path: the page that is open stays until the next one is
        // there. A link followed in the peek shows its page here, as in Notion.
        <LazyNotePage client={client} path={path} peek linksOpen="peek" />
      )}
    </div>
  );
}
