// What a run wants to change, waiting for the person: the files with their
// changes, and Apply, which writes them as one change that Undo takes back,
// or Discard. Planned again when the notes changed meanwhile.

import { useCallback, useEffect, useState } from "react";

import { Button } from "../../ui/Button";
import { Wait } from "../../ui/Wait";
import { ChangeSet } from "../chat/changes/ChangeSet";
import { wrote } from "../chat/changes/changes";
import type { ChangesView, Recalculated } from "../chat/types";
import { message } from "../review/store";
import { ConfirmBar } from "../review/ui";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import type { Run } from "./types";
import { loadAutomations } from "./useAutomations";
import { momentWords } from "./when";

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function Result({ run }: { run: Run }) {
  const client = useWorkspace((s) => s.client);
  const [view, setView] = useState<ChangesView | null>(null);
  const [dropped, setDropped] = useState<Recalculated["dropped"]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<"apply" | "recalc" | "discard" | null>(null);
  const [asking, setAsking] = useState(false);
  const { id, title, changes } = run;

  const read = useCallback(async () => {
    if (client && changes) setView(await client.automationChanges(id));
  }, [client, id, changes]);
  useEffect(() => {
    let here = true;
    read().catch((err: unknown) => here && setProblem(message(err)));
    return () => {
      here = false;
    };
  }, [read]);

  if (!client) return null;
  /** Does one of the buttons' work; what goes wrong is said here, and everything stays. */
  const act = async (what: "apply" | "recalc" | "discard", work: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(message(err));
    }
    setBusy(null);
  };
  const apply = () =>
    act("apply", async () => {
      // What is still being typed is saved first (with-saves.ts), so nothing is written over it.
      const done = await client.automationApply(id);
      if (done.status === "stale") {
        await read();
        setProblem("Some notes changed since, so nothing was written. Recalculate the changes, or discard them.");
        return;
      }
      wrote(done.paths);
      if (done.paths.length > 0) useWorkspace.getState().toast(`Applied ${many(done.paths.length, "change")} from “${title}”`, undoCommitted(done.commit, { said: `Took back what “${title}” changed` }));
      await loadAutomations();
    });
  const recalc = () =>
    act("recalc", async () => {
      setDropped((await client.automationRecalc(id)).dropped);
      await read();
    });
  const discard = () =>
    act("discard", async () => {
      setAsking(false);
      await client.automationDiscard(id);
      await loadAutomations();
    });

  const stale = view?.files.some((file) => file.stale) ?? false;
  return (
    <section className="kasten-auto-result" aria-label={`Results of “${title}”, ${momentWords(run.started)}`}>
      <header>
        <h3>Waits for your look</h3>
        <span className="kasten-auto-quiet">{momentWords(run.started)}</span>
        <span className="flex-1" />
        <Button disabled={busy !== null} onClick={() => setAsking(true)}>
          Discard
        </Button>
        {changes ? (
          <Button tone="primary" disabled={busy !== null || !view || stale} title={stale ? "Recalculate the changes first" : "Write these changes to your notes, as one change"} onClick={() => void apply()}>
            {busy === "apply" ? "Applying…" : "Apply"}
          </Button>
        ) : (
          <Button disabled={busy !== null} title="Everything it proposed is decided in Review" onClick={() => void apply()}>
            Done
          </Button>
        )}
      </header>
      {asking && <ConfirmBar title="Discard these results?" detail="They were never written to your notes, and are gone for good. What it left in Review is declined. The automation stays as it is." confirm="Discard" onConfirm={() => void discard()} onCancel={() => setAsking(false)} />}
      {run.said && <p className="kasten-auto-said">{run.said}</p>}
      {run.proposals.length > 0 && (
        <p className="kasten-auto-note">
          {many(run.proposals.length, "change")}, such as a note to move, {run.proposals.length === 1 ? "is" : "are"} not shown here.{" "}
          <button type="button" className="kasten-auto-link" onClick={() => useWorkspace.getState().go({ view: "review" })}>
            Look at {run.proposals.length === 1 ? "it" : "them"} in Review
          </button>
        </p>
      )}
      {view ? (
        <ChangeSet view={view} by="the automation" dropped={dropped} problem={problem} busy={busy === "recalc"} onRecalc={() => void recalc()} />
      ) : problem ? (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      ) : (
        changes && <Wait label="Reading the changes" />
      )}
    </section>
  );
}
