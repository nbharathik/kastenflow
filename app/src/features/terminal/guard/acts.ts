// What the person does about a session's changes: restore one, keep it, or
// undo them all. Each shows at once, and what a restore or an undo did can be
// taken back from its notice.

import { said } from "../../../lib/said";
import { count } from "../../review/words";
import { undoTheUndo } from "../../review/session-undo";
import { flushOpenPage } from "../../workspace/page/open-page";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { NoLongerFits, NotUndone, takeBack } from "../../workspace/take-back";
import { terminalBackend } from "../backend";
import type { GuardChange } from "../types";
import { acting, panelOf, readAgain, reportOf, setPanel } from "./report";
import { changeTitle } from "./words";

/** Puts back what an undo of `commits` took away. */
async function putBack(session: string, commits: readonly string[]): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return false;
  await flushOpenPage();
  const { reverted, conflict } = await undoTheUndo(client, commits);
  readAgain(session);
  await reloadLists();
  if (conflict) throw new NotUndone(conflict.path, conflict.detail.toLowerCase());
  return reverted.length > 0;
}

/** Undoes one change of the session: what it touched is as it was before. */
export async function restore(session: string, change: GuardChange): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return;
  const name = `“${changeTitle(change)}”`;
  const back = async () => {
    await acting(
      session,
      (one) => (one.commit === change.commit ? { ...one, undone: true } : one),
      async () => {
        // Typing waiting to be written is a change like any other, so it is seen as one.
        await flushOpenPage();
        await takeBack(client, change.commit);
      },
    );
    await reloadLists();
    return true;
  };
  try {
    await back();
    toast(`Restored ${name}`, { label: "Undo", run: () => putBack(session, [change.commit]), again: back });
  } catch (err) {
    if (err instanceof NoLongerFits) toast(err.message, "failed");
    else said(`Could not restore ${name}`, () => restore(session, change))(err);
  }
}

/** The person looked at a change and it may stay. */
export async function keep(session: string, change: GuardChange): Promise<void> {
  const name = `“${changeTitle(change)}”`;
  try {
    await acting(
      session,
      (one) => (one.commit === change.commit ? { ...one, kept: true } : one),
      () => terminalBackend().keep(session, [change.commit]),
    );
  } catch (err) {
    said(`Could not keep ${name}`, () => keep(session, change))(err);
  }
}

/** Takes back every change of the session that still stands. One that a later edit stands on stays, and is named. */
export async function undoAll(session: string, label: string, running: boolean): Promise<void> {
  const { toast } = useWorkspace.getState();
  if (panelOf(session).busy) return;
  setPanel(session, { busy: true });
  try {
    await flushOpenPage();
    const { reverted, conflicts } = await acting(
      session,
      (one) => one,
      () => terminalBackend().undoAll(session),
    );
    setPanel(session, { conflicts, ...(conflicts.length > 0 ? { open: "changes" as const, asked: true } : {}) });
    await reloadLists();
    const left = conflicts.length > 0 ? `, ${conflicts.length} could not be` : "";
    const goesOn = running ? `. ${label} still runs and may change more` : "";
    // What two agents may have made is not one session's to undo.
    const shared = reportOf(session)?.changes.some((c) => c.shared && !c.undone);
    if (reverted.length === 0) toast(conflicts.length > 0 ? "Nothing was undone: the pages changed since" : shared ? "Nothing was undone: either agent may have made what is left" : "Nothing left to undo");
    else
      toast(`${count(reverted.length, "change")} undone${left}${goesOn}`, {
        label: "Undo",
        run: async () => {
          const did = await putBack(session, reverted);
          setPanel(session, { conflicts: [] });
          return did;
        },
      });
  } catch (err) {
    said("Could not undo the changes", () => undoAll(session, label, running))(err);
  } finally {
    setPanel(session, { busy: false });
  }
}
