// An open page's agent marks: read when the
// page loads, and again when it reloads after an agent's edit, and what the
// badge on them does: accept, undo the session, or show it in History.

import { useEffect, useMemo, useRef, useState } from "react";

import type { AgentMark, Undone, VaultClient } from "../../../lib/vault/types";
import type { AgentActions } from "../../pages/editor/blocks/agent-marks";
import { useLive } from "../../live/store";
import { agentMarksChanged } from "../../review/agent-marked";
import { showSession } from "../../review/session-request";
import { useReview } from "../../review/store";
import { count } from "../../review/words";
import { useWorkspace } from "../store";
import { flushPath, reloadOpenPage } from "./open-page";
import type { PageSession } from "./page-session";

const NONE: AgentMark[] = [];
/** How long a page is open before its marks are looked up. */
const MARKS_AFTER_MS = 250;

function undoneWords({ reverted, conflict }: Undone): string {
  if (!conflict) return `Undid the session: ${count(reverted.length, "change")} reverted`;
  const after = reverted.length > 0 ? `, after reverting ${count(reverted.length, "change")}` : "";
  return `The undo stopped at “${conflict.summary}”${after}: ${conflict.detail}`;
}

/** The marks for the page `session` shows. `shown` is the version of the file
 * the editor was given, null when that is not the file's own body: typing
 * waiting to be written would put lines elsewhere, so the marks stay those of
 * the version before, or none. */
export function useAgentMarks(client: VaultClient, session: PageSession, shown: string | null): { marks: readonly AgentMark[]; agent: AgentActions } {
  const [marks, setMarks] = useState<readonly AgentMark[]>(NONE);

  // A change that came into the open editor moved the lines the marks are for.
  const came = useLive((s) => s.came[session.path]?.steps.length ?? 0);

  useEffect(() => {
    if (shown === null) return;
    let live = true;
    // Walks the note's history in the core: asked only once the page has stayed a moment, not for pages clicked past.
    const timer = setTimeout(() => {
      client.agentMarks(session.path).then(
        (found) => live && setMarks(found),
        // Marks are a guide only: without them the page works as ever.
        () => {},
      );
    }, MARKS_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, session, shown, came]);

  // An Undo of all that came is the person's own change, and waits to be written: the marks are those of the file after it.
  const had = useRef(0);
  useEffect(() => {
    const over = had.current > 0 && came === 0;
    had.current = came;
    if (!over) return;
    let live = true;
    flushPath(session.path)
      .then(() => client.agentMarks(session.path))
      .then(
        (found) => live && setMarks(found),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [client, session, came]);

  const agent = useMemo<AgentActions>(
    () => ({
      async accept() {
        await flushPath(session.path);
        await client.acceptAgentMarks(session.path);
        setMarks(await client.agentMarks(session.path));
        agentMarksChanged();
        useWorkspace.getState().toast("Accepted: the agent's writing on this page is kept as it stands");
      },
      async undo(id) {
        await flushPath(session.path);
        const undone = await client.undoSession(id);
        useWorkspace.getState().toast(undoneWords(undone));
        void useWorkspace.getState().refresh();
        void useReview.getState().refresh();
        agentMarksChanged();
        reloadOpenPage(session.path);
      },
      history: (id) => showSession(id),
    }),
    [client, session],
  );

  return { marks, agent };
}
