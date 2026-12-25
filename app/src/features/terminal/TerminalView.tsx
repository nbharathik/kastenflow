// The terminal's view: what runs in this tab, with the guardrails around it,
// or the screen to start something.

import "./terminal.css";

import { useEffect, useMemo } from "react";

import type { PluginViewProps } from "../../plugins/types";
import type { MenuEntry } from "../../shell/menu-types";
import type { PaneAction } from "../../ui/PaneBar";
import { ViewFrame } from "../../ui/ViewFrame";
import { useTabId } from "../workspace/pane-context";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { copyAll, openTerminal } from "./actions";
import { GuardFrame } from "./guard/GuardFrame";
import { clear, findIn, start } from "./registry";
import { Screen } from "./Screen";
import { Start } from "./Start";
import { idIn, isLive, kindIn, kindName, newPlace, useTerminal } from "./store";

export default function TerminalView({ place }: PluginViewProps) {
  const tab = useTabId();
  const id = idIn(place);
  // Opened by its name alone (from the sidebar): the tab gets a terminal of its own.
  useEffect(() => {
    if (id === null && tab !== null) useWorkspace.getState().settlePlace(tab, newPlace());
  }, [id, tab]);
  return id === null ? null : <Here key={id} id={id} place={place} />;
}

function Here({ id, place }: PluginViewProps & { id: string }) {
  const terminal = useTerminal(id);
  const on = terminal !== undefined && terminal.phase !== "failed";
  const kind = terminal?.kind ?? kindIn(place);
  const name = kindName(kind);

  const actions = useMemo<PaneAction[]>(
    () => [
      ...(on ? [{ id: "find", label: "Find", icon: "search" as const, quiet: true, onSelect: () => findIn(id) }] : []),
      { id: "new", label: "New terminal", icon: "plus", quiet: true, onSelect: () => void openTerminal(null) },
    ],
    [on, id],
  );
  const more = useMemo<MenuEntry[]>(
    () => [
      ...(on
        ? [
            { label: "Copy the output", onSelect: () => void copyAll(id) },
            { label: "Clear", onSelect: () => clear(id) },
          ]
        : []),
      { label: "Terminal settings", onSelect: () => openSettingsAt({ group: "plugins" }) },
    ],
    [on, id],
  );
  const path = useMemo(() => (kind && kind !== "shell" ? [{ id, label: kindName(kind) }] : undefined), [id, kind]);

  return (
    <ViewFrame title="Terminal" width="full" path={path} actions={actions} more={more}>
      {on ? (
        <GuardFrame session={terminal.session} label={name} running={isLive(terminal)}>
          <Screen terminal={terminal} onAgain={() => void start(id, terminal.kind, terminal.safe)} />
        </GuardFrame>
      ) : (
        <Start id={id} before={kind} problem={terminal?.problem ?? null} />
      )}
    </ViewFrame>
  );
}
