// One automation: what it does, its switch, the results that wait for a look,
// and its history.

import { useEffect, useState } from "react";

import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import { projectName, runNow } from "./actions";
import { isOn, press } from "./AutomationList";
import type { Ask } from "./AutomationsView";
import { asks } from "./draft";
import { OnSwitch } from "./OnSwitch";
import { openAutomation } from "./requests";
import { Result } from "./Result";
import { Runs, toneOf } from "./Runs";
import type { Automation, Run } from "./types";
import { momentWords } from "./when";
import { askedWords, opening, sentence, STATE_WORDS } from "./words";

/** The history shows this many, the newest first. */
const SHOWN = 50;

interface Props {
  path: string;
  automation: Automation | undefined;
  /** The list was read: without the automation in it, it is gone. */
  loaded: boolean;
  /** Counts the changes heard. */
  turn: number;
  ask: Ask;
}

function useRuns(path: string, turn: number) {
  const client = useWorkspace((s) => s.client);
  const [state, setState] = useState<{ path: string; runs: Run[] | null; error: string | null }>({ path, runs: null, error: null });
  useEffect(() => {
    if (!client) return;
    let here = true;
    client.automationRuns(path, SHOWN).then(
      (runs) => here && setState({ path, runs, error: null }),
      (err: unknown) => here && setState((was) => ({ path, runs: was.path === path ? was.runs : null, error: message(err) })),
    );
    return () => {
      here = false;
    };
  }, [client, path, turn]);
  return state.path === path ? state : { runs: null, error: null };
}

const nextWords = ({ on, next, draft }: Automation): string => (!on ? "None, it is off" : next !== null ? opening(momentWords(next)) : draft?.when.kind === "button" ? "When you press Run now" : "With the next note");

/** When it runs next, how the last run went (one that waits stands below, in full), which agent it asks with which model, and what. */
function Glance({ automation, last, onModel }: { automation: Automation; last: Run | null; onModel(): void }) {
  const step = automation.draft ? asks(automation.draft) : undefined;
  const asked = step ? automation.draft!.prompt.trim() : "";
  return (
    <dl className="kasten-auto-facts kasten-auto-glance">
      <div>
        <dt>Next run</dt>
        <dd>{nextWords(automation)}</dd>
      </div>
      {last?.state !== "waiting" && (
        <div>
          <dt>Last result</dt>
          <dd>
            {last ? (
              <>
                <span className={toneOf(last.state)}>{STATE_WORDS[last.state]}</span>, {momentWords(last.started)}
                {last.problem && <span className="kasten-auto-glance-why">{last.problem}</span>}
              </>
            ) : (
              "It has not run yet"
            )}
          </dd>
        </div>
      )}
      {step && (
        <div>
          <dt>Agent</dt>
          <dd>
            <button type="button" className="kasten-auto-agent" title="Choose its model" onClick={onModel}>
              {askedWords(step)}
              <Icon name="chevron-down" className="size-3.5" />
            </button>
          </dd>
        </div>
      )}
      {asked && (
        <div>
          <dt>It is asked</dt>
          <dd className="kasten-auto-asked">{asked}</dd>
        </div>
      )}
    </dl>
  );
}

export function AutomationPage({ path, automation, loaded, turn, ask }: Props) {
  const { runs, error } = useRuns(path, turn);
  const title = automation?.title ?? "Automation";
  const waiting = runs?.filter((run) => run.state === "waiting") ?? [];
  const draft = automation?.draft;
  return (
    <ViewFrame
      title="Automations"
      width="page"
      className="pb-24"
      path={[{ id: path, label: title }]}
      actions={
        automation && draft
          ? [
              { id: "run", label: "Run now", icon: "zap", text: true, onSelect: () => void runNow(automation) },
              { id: "try", label: "Try it", icon: "eye", onSelect: () => ask.tryOut(draft) },
              { id: "edit", label: "Edit", icon: "edit", onSelect: () => ask.edit(automation) },
            ]
          : []
      }
      more={automation && draft ? [{ label: "Move to trash", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: () => ask.trash(automation) }] : undefined}
    >
      {!automation ? (
        loaded ? (
          <EmptyState icon="zap" title="This automation is gone." text="Its file was moved or put in the trash." action={{ label: "All automations", run: () => openAutomation() }} />
        ) : (
          <Wait view label="Reading the automation" />
        )
      ) : (
        <>
          <header className="kasten-auto-head">
            <h2>{title}</h2>
            {draft && <OnSwitch title={title} on={isOn(automation)} onPress={() => press(automation, ask)} />}
          </header>
          {draft ? <p className="kasten-auto-sentence">{sentence(draft, projectName)}</p> : <p className="text-danger">This file cannot run: {automation.problem ?? "it could not be read"}</p>}
          {draft && automation.problem && <p className="kasten-auto-state text-danger">{automation.problem}</p>}
          {automation.changed ? (
            <p className="kasten-auto-state">
              <span className="text-warning">Changed since you turned it on, so it does not run.</span>{" "}
              <Button size="sm" onClick={() => ask.turnOn(automation)}>
                Look and turn on
              </Button>
            </p>
          ) : (
            draft && <Glance automation={automation} last={runs?.[0] ?? automation.last} onModel={() => ask.edit(automation, "model")} />
          )}
          {!draft && (
            <p className="kasten-auto-state">
              <Button size="sm" onClick={() => ask.trash(automation)}>
                Move to trash
              </Button>
            </p>
          )}
          {waiting.map((run) => (
            <Result key={run.id} run={run} />
          ))}
          <section aria-labelledby="kasten-auto-history" className="kasten-auto-history">
            <h3 id="kasten-auto-history">History</h3>
            {error && !runs ? <ErrorState title="Its history could not be read" message={error} /> : runs ? <Runs runs={runs} /> : <Wait label="Reading its history" />}
          </section>
        </>
      )}
    </ViewFrame>
  );
}
