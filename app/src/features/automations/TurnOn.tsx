// Before an automation is turned on: what it does and when, what it may use,
// and what comes of it. Turning on takes the file exactly as it is shown here.

import { useEffect, useId, useState, type ReactNode } from "react";

import { say } from "../../lib/say";
import { Button, IconButton } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import { projectName } from "./actions";
import { asks } from "./draft";
import type { Automation, Draft, EngineInfo, Estimate } from "./types";
import { loadAutomations } from "./useAutomations";
import { momentWords, nextTime } from "./when";
import { askedWords, dollarsWords, opening, sentence, whenWords } from "./words";

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** What a run uses and the most it may. */
function UseWords({ estimate, draft }: { estimate: Estimate; draft: Draft }) {
  const runs = estimate.runs;
  return (
    <>
      <p>
        About {estimate.tokens.toLocaleString()} tokens a run, an estimate. It is stopped at {estimate.most.toLocaleString()} tokens, {draft.limits.turns} requests or {draft.limits.minutes} minutes
        {estimate.dollars !== null ? `, or at ${dollarsWords(estimate.dollars)} where the engine tells its cost` : ""}.
      </p>
      <p>
        {runs !== null ? `That is about ${runs.toLocaleString()} ${runs === 1 ? "run" : "runs"} in a month. ` : ""}Never more than {draft.limits["runs-a-day"]} a day.
      </p>
    </>
  );
}

export function TurnOn({ automation, onClose }: { automation: Automation; onClose(): void }) {
  const id = useId();
  const client = useWorkspace((s) => s.client);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [engine, setEngine] = useState<EngineInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { path, hash, title, draft } = automation;
  const ask = draft ? asks(draft) : undefined;
  const engineId = ask?.engine;

  useEffect(() => {
    if (!client || !draft || !engineId) return;
    let here = true;
    Promise.all([client.automationEstimate(draft), client.automationEngines()]).then(
      ([found, engines]) => {
        if (!here) return;
        setEstimate(found);
        setEngine(engines.find((one) => one.engine === engineId) ?? null);
      },
      (err: unknown) => here && setProblem(message(err)),
    );
    return () => {
      here = false;
    };
  }, [client, draft, engineId]);

  if (!client || !draft) return null;
  const turnOn = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await client.automationSwitch(path, hash, true);
      await loadAutomations();
      say(`Turned on “${title}”`);
      onClose();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  const next = nextTime(draft.when);
  return (
    <Modal labelledBy={`${id}-title`} describedBy={`${id}-body`} onClose={onClose} className="ui-dialog kasten-auto-dialog">
      <header className="kasten-auto-dialog-head">
        <h2 id={`${id}-title`} className="ui-dialog-title">
          Turn on “{title}”
        </h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div id={`${id}-body`} className="kasten-auto-on">
        {automation.changed && <p className="text-muted">Its file changed since you turned it on. This is what it does now.</p>}
        <p className="kasten-auto-sentence">{sentence(draft, projectName)}</p>
        <dl className="kasten-auto-facts">
          <Fact name="Next run">{next ? opening(momentWords(next.getTime())) : whenWords(draft.when)}</Fact>
          <Fact name="What it uses">{!ask ? "No model is asked, so it costs nothing." : estimate ? <UseWords estimate={estimate} draft={draft} /> : problem ? "Not known" : "Working it out…"}</Fact>
          {ask && (
            <Fact name="Agent">
              <p>{askedWords(ask)}</p>
              {engine && (!engine.ready || engine.note) && (
                <p>
                  {!engine.ready && <strong className="kasten-auto-warn">Not ready. </strong>}
                  {engine.note}
                </p>
              )}
            </Fact>
          )}
          <Fact name="When it runs">Only while this computer and KastenFlow are on. Another computer runs it as well if you turn it on there.{draft.when.kind === "time" && " A run that was missed is made up for once."}</Fact>
          <Fact name="Its results">{draft.withoutReview ? "They are written at once, without your look. Undo takes a whole run back." : "They wait here and in the Inbox. Nothing is in your notes until you apply them."}</Fact>
        </dl>
        {problem && (
          <p role="alert" className="text-danger">
            {problem}
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button autoFocus tone="primary" disabled={busy} onClick={() => void turnOn()}>
          Turn on
        </Button>
      </footer>
    </Modal>
  );
}
