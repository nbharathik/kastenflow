// The terminal plugin: Claude Code, Codex and a plain shell in a tab. What is
// here loads with the window, so it only names things; the view, the emulator
// and all that starts a program load when the first one is asked for.

import { lazy } from "react";

import { idIn, kindIn, kindName, TERMINAL_VIEW, terminalState } from "../../features/terminal/store";
import { TabMark } from "../../features/terminal/TabMark";
import { useWorkspace } from "../../features/workspace/store";
import { said } from "../../lib/said";
import type { PluginContributions } from "../types";

type Actions = typeof import("../../features/terminal/actions");

const act = (run: (actions: Actions) => unknown) => (): void => void import("../../features/terminal/actions").then(run).catch(said("Could not open the terminal"));

/** The terminal in front, when something was started in it. */
function inFront(): string | null {
  const id = idIn(useWorkspace.getState().place);
  return id !== null && terminalState(id) ? id : null;
}
const there = (): boolean => inFront() !== null;
const onFront = (run: (actions: Actions, id: string) => unknown) =>
  act((actions) => {
    const id = inFront();
    if (id !== null) run(actions, id);
  });

const WORDS = "terminal console shell command line agent claude code codex";

export const terminalContributions: PluginContributions = {
  views: [
    {
      id: TERMINAL_VIEW,
      title: "Terminal",
      icon: "terminal",
      lazy: lazy(() => import("../../features/terminal/TerminalView")),
      face: (place) => ({ icon: "terminal", title: kindName(kindIn(place)) }),
      mark: TabMark,
    },
  ],
  commands: [
    { id: "terminal", label: "Go to the terminal, or back", words: `${WORDS} show toggle focus`, run: act((a) => a.goToTerminal()) },
    { id: "new-terminal", label: "New terminal", words: `${WORDS} open`, run: act((a) => a.openTerminal(null)) },
    { id: "terminal-beside", label: "Terminal beside this page", words: `${WORDS} split right`, run: act((a) => a.openTerminal(null, "right")) },
    { id: "start-claude-code", label: "Start Claude Code", words: `${WORDS} anthropic run`, run: act((a) => a.openTerminal("claude-code")) },
    { id: "start-codex", label: "Start Codex", words: `${WORDS} openai run`, run: act((a) => a.openTerminal("codex")) },
    { id: "terminal-find", label: "Terminal: find", words: "search output", when: there, run: onFront((a, id) => a.findIn(id)) },
    { id: "terminal-clear", label: "Terminal: clear", words: "empty scrollback", when: there, run: onFront((a, id) => a.clear(id)) },
    { id: "terminal-copy", label: "Terminal: copy the output", words: "clipboard text", when: there, run: onFront((a, id) => a.copyAll(id)) },
  ],
  newItems: [{ id: "terminal", label: "New terminal", icon: "terminal", words: WORDS, run: act((a) => a.openTerminal(null)) }],
  sidebar: [{ id: TERMINAL_VIEW, label: "Terminal", icon: "terminal", group: "tools", after: "chat" }],
  settingsSection: { title: "Terminal", render: lazy(() => import("../../features/terminal/Settings")) },
};
