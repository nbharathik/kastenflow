// One automation: what it does, its switch, the results that wait for a look,
// and its history.

import { useEffect, useState } from "react";

import { Button } from "../../ui/Button";
import { EmptyState, ErrorState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import { projectName, runNow } from "./actions";
import { isOn, press } from "./AutomationList";
import type { Ask } from "./AutomationsView";
import { OnSwitch } from "./OnSwitch";
import { openAutomation } from "./requests";
import { Result } from "./Result";
import { Runs } from "./Runs";
import type { Automation, Run } from "./types";
import { momentWords } from "./when";
import { sentence } from "./words";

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
              { id: "trash", label: "Move to trash", icon: "trash", quiet: true, onSelect: () => ask.trash(automation) },
            ]
          : []
      }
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
            draft && <p className="kasten-auto-state">{!automation.on ? "Off" : automation.next !== null ? `On. Next run ${momentWords(automation.next)}` : "On"}</p>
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
