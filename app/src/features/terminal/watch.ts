// What becomes of a terminal whose tab closes. What runs in it goes on, and
// the terminal's main page lists it until it ends or is ended there: nothing
// is asked, and nothing stops behind the person's back. What is over goes with
// its tab, and so does a shell nobody used. Only the app itself asks before it
// goes, as all of it ends then (before-close.ts).

import { askBeforeLeaving, type Question } from "../workspace/before-close";
import type { Layout, Tab } from "../workspace/layout";
import { useWorkspace } from "../workspace/store";
import { terminalBackend } from "./backend";
import { idIn, isLive, runName, terminalState, useTerminals, type TerminalState } from "./store";

/** The terminals of a tab: the one it shows, and those its own steps lead back or forward to. */
const inTab = (tab: Tab): string[] =>
  [tab.place, ...[...tab.back, ...tab.forward].filter((step) => !step.tab || step.tab === tab.id)].flatMap((place) => idIn(place) ?? []);

const tabsOf = (layout: Layout): Tab[] => layout.panes.flatMap((pane) => pane.tabs);
const inLayout = (layout: Layout): Set<string> => new Set(tabsOf(layout).flatMap(inTab));
export const hasTab = (id: string): boolean => inLayout(useWorkspace.getState().layout).has(id);

/** What the registry does for it. */
interface Registry {
  /** Ends a terminal for good. */
  end(id: string): void;
  /** Whether a shell waits for the next line, where its system does not say. */
  waits(id: string): boolean;
}

/** Whether something runs in a terminal that would be lost: an agent, or a program in a shell. */
async function works(terminal: TerminalState, { waits }: Registry): Promise<boolean> {
  if (!isLive(terminal) || !terminal.backend) return isLive(terminal);
  if (terminal.kind === "shell" && (!terminal.used || waits(terminal.id))) return false;
  // A shell that cannot say counts as idle: a question that comes for nothing teaches to press past it.
  return terminalBackend().busy(terminal.backend).catch(() => terminal.kind !== "shell");
}

/** What is asked as the app goes; null when nothing would be lost. */
async function question(registry: Registry): Promise<Question | null> {
  const live = Object.values(useTerminals.getState().of).filter(isLive);
  const working = (await Promise.all(live.map(async (terminal) => ((await works(terminal, registry)) ? [terminal] : [])))).flat();
  const [first] = working;
  if (!first) return null;
  const many = working.length > 1;
  const name = first.kind === "shell" ? "A program in the terminal" : runName(first.kind);
  return {
    title: `${many ? `${working.length} terminals are` : `${name} is`} still running. Close KastenFlow?`,
    text: `${many ? "What runs in them stops" : "It stops where it is"}. Changes already made stay.`,
    confirm: "Close KastenFlow",
  };
}

/** The terminals that were shown by tabs closed in one go. */
const closedNow = new Set<string>();

/** Says once that what ran in closed tabs goes on, where it is found again, and how to end it. */
function goesOn(end: (id: string) => void): void {
  const live = [...closedNow].flatMap((id) => (isLive(terminalState(id)) && !hasTab(id) ? [terminalState(id)!] : []));
  closedNow.clear();
  const [first] = live;
  if (!first) return;
  const many = live.length > 1;
  const name = many ? `${live.length} terminals keep` : `${first.kind === "shell" ? "The shell" : runName(first.kind)} keeps`;
  useWorkspace.getState().toast(`${name} running. Open ${many ? "them" : "it"} again under Terminal.`, { label: many ? "End them" : "End it", run: () => live.forEach(({ id }) => end(id)) });
}

/** A terminal lost its last tab. */
function lost(id: string, shown: boolean, end: (id: string) => void): void {
  const terminal = terminalState(id);
  if (!terminal) return;
  if (!isLive(terminal) || (terminal.kind === "shell" && !terminal.used)) return end(id);
  // One that was only among the steps of a tab is on the main page as it was before.
  if (!shown) return;
  if (closedNow.size === 0) queueMicrotask(() => goesOn(end));
  closedNow.add(id);
}

let watching = false;

/** Starts watching the tabs, once. */
export function watchLayout(registry: Registry): void {
  if (watching) return;
  watching = true;
  const { end } = registry;
  askBeforeLeaving(() => question(registry));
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
    const gone = [...before].filter((id) => !now.has(id));
    if (gone.length > 0) {
      const open = new Set(tabsOf(state.layout).map((tab) => tab.id));
      const shown = new Set(tabsOf(was.layout).flatMap((tab) => (open.has(tab.id) ? [] : (idIn(tab.place) ?? []))));
      for (const id of gone) lost(id, shown.has(id), end);
    }
    before = now;
  });
  // One that ends with no tab to show it has nothing left to list.
  useTerminals.subscribe(({ of }, was) => {
    if (of === was.of) return;
    for (const terminal of Object.values(of)) if (!isLive(terminal) && isLive(was.of[terminal.id]) && !hasTab(terminal.id)) queueMicrotask(() => end(terminal.id));
  });
}
