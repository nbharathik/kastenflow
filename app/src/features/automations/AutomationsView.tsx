// Automations: work that happens by itself, on this computer. The list, or
// one of them with its results and its history, and the dialogs both open.

import "./automations.css";

import { useEffect, useState } from "react";

import { useWorkspace } from "../workspace/store";
import { trashAutomation } from "./actions";
import { AutomationList } from "./AutomationList";
import { AutomationPage } from "./AutomationPage";
import { Editor } from "./Editor";
import { openAutomation, useAutomationRequests } from "./requests";
import { NewDialog } from "./NewAutomation";
import { TryIt } from "./TryIt";
import { TurnOn } from "./TurnOn";
import type { Automation, Draft } from "./types";
import { loadAutomations, useAutomations } from "./useAutomations";

/** What the list and a page ask of the view. */
export interface Ask {
  make(draft?: Draft): void;
  /** Opens it to be changed, at its agent's model when that is what was pressed. */
  edit(automation: Automation, at?: "model"): void;
  tryOut(draft: Draft): void;
  turnOn(automation: Automation): void;
  trash(automation: Automation): void;
}

interface Editing {
  draft: Draft;
  of?: Automation;
  at?: "model";
}

export function AutomationsView({ path }: { path?: string }) {
  const { list, error, turn } = useAutomations();
  const asked = useAutomationRequests((s) => s.making);
  const [making, setMaking] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [trying, setTrying] = useState<Draft | null>(null);
  const [turning, setTurning] = useState<Automation | null>(null);

  useEffect(() => {
    if (!asked) return;
    useAutomationRequests.setState({ making: false });
    setMaking(true);
  }, [asked]);

  const ask: Ask = {
    make: (draft) => (draft ? setEditing({ draft }) : setMaking(true)),
    edit: (automation, at) => automation.draft && setEditing({ draft: automation.draft, of: automation, at }),
    tryOut: setTrying,
    turnOn: setTurning,
    trash: (automation) => void trashAutomation(automation).then((gone) => gone && path === automation.path && openAutomation()),
  };

  const saved = async (made: Automation, was?: Automation) => {
    setEditing(null);
    await loadAutomations();
    openAutomation(made.path);
    // A new one is off, and one that was on waits to be turned on as it is now: the next thing to decide.
    if (!was || was.on || was.changed) setTurning(made);
    else useWorkspace.getState().toast(`Saved “${made.title}”`);
  };
  /** What was typed is not lost with the dialog. */
  const closed = (unsaved: Draft | null) => {
    const was = editing;
    setEditing(null);
    if (unsaved) useWorkspace.getState().toast(`${unsaved.title.trim() ? `“${unsaved.title.trim()}”` : "The automation"} was not saved`, { label: "Go on", run: () => setEditing({ draft: unsaved, of: was?.of }) });
  };

  const one = path ? list?.find((automation) => automation.path === path) : undefined;
  return (
    <>
      {path ? <AutomationPage path={path} automation={one} loaded={list !== null} turn={turn} ask={ask} /> : <AutomationList list={list} error={error} ask={ask} />}
      {making && (
        <NewDialog
          onPick={(draft) => {
            setMaking(false);
            setEditing({ draft });
          }}
          onClose={() => setMaking(false)}
        />
      )}
      {editing && <Editor key={editing.of?.path ?? "new"} draft={editing.draft} of={editing.of} at={editing.at} onSaved={(made) => void saved(made, editing.of)} onTry={setTrying} onClose={closed} />}
      {trying && <TryIt draft={trying} onClose={() => setTrying(null)} />}
      {turning && <TurnOn automation={turning} onClose={() => setTurning(null)} />}
    </>
  );
}
