// Which terminals still have a tab. One whose tab closed ends, after the
// question that closing asks (before-close.ts, registered here). One that runs
// and only lost its tab on the way, when a tab went on to another page and its
// steps were dropped, is not ended behind the person's back: a notice offers it.

import { beforeClose, type Question } from "../workspace/before-close";
import type { Layout, Tab } from "../workspace/layout";
import { useWorkspace } from "../workspace/store";
import { terminalBackend } from "./backend";
import { idIn, isLive, kindName, placeFor, terminalState, useTerminals, type TerminalState } from "./store";

/** The terminals of a tab: the one it shows, and those its own steps lead back or forward to. */
const inTab = (tab: Tab): string[] =>
  [tab.place, ...[...tab.back, ...tab.forward].filter((step) => !step.tab || step.tab === tab.id)].flatMap((place) => idIn(place) ?? []);

const inLayout = (layout: Layout): Set<string> => new Set(layout.panes.flatMap((pane) => pane.tabs.flatMap(inTab)));

/** Whether something works in a terminal: an agent that runs, or a shell with a program in it. */
async function works(terminal: TerminalState): Promise<boolean> {
  if (!isLive(terminal) || !terminal.backend) return isLive(terminal);
  // A shell that cannot say counts as idle: a question that comes for nothing teaches to press past it.
  return terminalBackend().busy(terminal.backend).catch(() => terminal.kind !== "shell");
}

const nameOf = (terminal: TerminalState) => (terminal.kind === "shell" ? "A program" : kindName(terminal.kind));

function question(working: readonly TerminalState[]): Question | null {
  const [first] = working;
  if (!first) return null;
  if (working.length > 1) return { title: `${working.length} terminals are still working. Close them?`, text: "What runs in them stops. Changes already made stay.", confirm: "Close them" };
  return { title: `${nameOf(first)} is still working. Close it?`, text: "It stops where it is. Changes already made stay.", confirm: "Close it" };
}

/** What closing `tabs` (or everything) asks first; null when nothing there runs. */
function ask(tabs: readonly Tab[] | "all"): Promise<Question | null> | null {
  const of = useTerminals.getState().of;
  const ids = tabs === "all" ? Object.keys(of) : staysWithout(tabs);
  const live = ids.flatMap((id) => (isLive(of[id]) ? [of[id]!] : []));
  if (live.length === 0) return null;
  return Promise.all(live.map(async (terminal) => ((await works(terminal)) ? [terminal] : []))).then((all) => question(all.flat()));
}

/** The terminals that go with `tabs`: those no other tab has. */
function staysWithout(tabs: readonly Tab[]): string[] {
  const closing = new Set(tabs.map((tab) => tab.id));
  const others = useWorkspace.getState().layout.panes.flatMap((pane) => pane.tabs.filter((tab) => !closing.has(tab.id)));
  const kept = new Set(others.flatMap(inTab));
  return [...new Set(tabs.flatMap(inTab))].filter((id) => !kept.has(id));
}

/** Terminals the person agreed to close, or whose tab was closed with nothing in them. */
const agreed = new Set<string>();

/** A terminal lost its last tab. */
async function lost(id: string, end: (id: string) => void): Promise<void> {
  const terminal = terminalState(id);
  if (!terminal) return;
  if (agreed.delete(id) || !isLive(terminal) || !(await works(terminal))) return end(id);
  // It may have come back while it was asked.
  if (inLayout(useWorkspace.getState().layout).has(id)) return;
  useWorkspace.getState().toast(`${nameOf(terminal)} is still working`, { label: "Show it", run: () => useWorkspace.getState().openTab(placeFor(id, terminal.kind)) });
}

let watching = false;

/** Starts watching the tabs, once. `end` ends a terminal for good. */
export function watchLayout(end: (id: string) => void): void {
  if (watching) return;
  watching = true;
  beforeClose({
    ask,
    agreed: (tabs) => {
      if (tabs !== "all") for (const id of staysWithout(tabs)) agreed.add(id);
    },
  });
  let before = inLayout(useWorkspace.getState().layout);
  useWorkspace.subscribe((state, was) => {
    // Another vault: its terminals went with it.
    if (state.client !== was.client && was.client) {
      for (const id of Object.keys(useTerminals.getState().of)) end(id);
      before = inLayout(state.layout);
      return;
    }
    if (state.layout === was.layout) return;
    const now = inLayout(state.layout);
    for (const id of before) if (!now.has(id)) void lost(id, end);
    before = now;
  });
}
