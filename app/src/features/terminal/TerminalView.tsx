// The terminal's view: what runs in this tab, with the guardrails around it,
// or the main page, with all that runs and what can be started.

import "./terminal.css";

import { useCallback, useEffect, useMemo } from "react";

import type { PluginViewProps } from "../../plugins/types";
import type { MenuEntry } from "../../shell/menu-types";
import type { PaneAction } from "../../ui/PaneBar";
import { ViewFrame } from "../../ui/ViewFrame";
import { useTabId } from "../workspace/pane-context";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { besidePage, canGoBeside, copyAll, openTerminal } from "./actions";
import { GuardFrame } from "./guard/GuardFrame";
import { clear, endRun, findIn, start } from "./registry";
import { Screen } from "./Screen";
import { Start } from "./Start";
import { idIn, isLive, kindIn, kindName, newPlace, runName, useTerminal } from "./store";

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
  const tab = useTabId();
  const terminal = useTerminal(id);
  const on = terminal !== undefined && terminal.phase !== "failed";
  const live = on && isLive(terminal);
  const kind = terminal?.kind ?? kindIn(place);
  const name = kindName(kind);
  // Two tabs cannot show one terminal: this one goes on to the main page, where it can be picked.
  const elsewhere = useCallback(() => tab !== null && useWorkspace.getState().settlePlace(tab, newPlace(), true), [tab]);
  const pages = useWorkspace(() => canGoBeside(id));

  const actions = useMemo<PaneAction[]>(
    () =>
      on
        ? [
            { id: "find", label: "Find", icon: "search", onSelect: () => findIn(id) },
            {
              id: "split",
              label: "Split view",
              icon: "split",
              onSelect: () => {},
              menu: [
                { label: "Another terminal beside it", onSelect: () => void openTerminal(null, "right") },
                { label: "Your last page beside it", disabled: !pages, onSelect: () => besidePage(id) },
              ],
            },
            { id: "new", label: "New terminal", icon: "plus", onSelect: () => void openTerminal(null) },
          ]
        : [],
    [on, id, pages],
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
      ...(live && kind ? ["divider" as const, { label: `End ${runName(kind)}`, onSelect: () => endRun(id) }] : []),
    ],
    [on, live, id, kind],
  );
  // The view's own name before it leads to the main page.
  const path = useMemo(() => (on && kind ? [{ id, label: runName(kind) }] : undefined), [on, id, kind]);

  return (
    <ViewFrame title="Terminal" width="full" path={path} actions={actions} more={more}>
      {on ? (
        <GuardFrame session={terminal.session} label={name} running={isLive(terminal)}>
          <Screen terminal={terminal} onAgain={() => void start(id, terminal.kind, terminal.safe)} onElsewhere={elsewhere} />
        </GuardFrame>
      ) : (
        <Start id={id} before={kind} problem={terminal?.problem ?? null} />
      )}
    </ViewFrame>
  );
}
