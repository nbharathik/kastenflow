// The browser preview's terminals: a shell that knows a few commands, and an
// agent that prints and makes changes. Nothing is started and no file is
// touched; it is there to show the window whole, and to try it out.

import { useWorkspace } from "../../workspace/store";
import type { Heard, OpenRequest, TerminalBackend } from "../backend";
import { counted } from "../guard/report";
import type { TerminalInfo } from "../types";
import { fakeAgent } from "./agent";
import { DEMO_COPY, DEMO_SESSION, guardDemo } from "./guard";
import { fakeShell } from "./shell";

/** A program made up here. */
export interface Fake {
  /** What the person types, as a terminal sends it. */
  typed(data: string): void;
  busy(): boolean;
  stop(): void;
}

export interface Around {
  print(text: string): void;
  exit(code: number): void;
}

const AGENTS: TerminalInfo["agents"] = [
  { id: "claude-code", label: "Claude Code", found: true, install: "", docs: "https://code.claude.com/docs/en/setup" },
  { id: "codex", label: "Codex", found: false, install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh", docs: "https://github.com/openai/codex#readme" },
  { id: "shell", label: "Shell", found: true, install: "", docs: "" },
];

export function demoBackend(): TerminalBackend {
  const guard = guardDemo();
  const running = new Map<string, Fake & { over(): void }>();
  const listeners = new Set<() => void>();
  let made = 0;
  let lent = false;
  /** How many of the made-up changes the agent has come to. */
  let done = 0;

  /** The open vault answers for the changes made up here. */
  const lend = () => {
    const { client } = useWorkspace.getState();
    if (lent || !client) return;
    lent = true;
    guard.lend(client);
  };

  const open = async ({ kind, safe }: OpenRequest, heard: Heard) => {
    const id = `demo-${++made}`;
    const text = new TextEncoder();
    const around: Around = {
      // Output comes on its own, never within the call that caused it.
      print: (line) => queueMicrotask(() => heard.output(text.encode(line))),
      exit: (code) => {
        running.delete(id);
        queueMicrotask(() => heard.exit(code));
      },
    };
    lend();
    if (kind === "shell") {
      running.set(id, { ...fakeShell(around), over: () => heard.exit(null) });
      return { id, session: null };
    }
    const changed = () => {
      done++;
      for (const listener of listeners) listener();
    };
    running.set(id, { ...fakeAgent(around, changed), over: () => heard.exit(null) });
    return { id, session: safe ? DEMO_COPY : DEMO_SESSION };
  };

  return {
    ...guard,
    info: async () => ({ ...(await guard.info()), agents: AGENTS }),
    open,
    write: async (id, data) => running.get(id)?.typed(data),
    resize: async () => {},
    ack: async () => {},
    busy: async (id) => running.get(id)?.busy() ?? false,
    close: async (id) => {
      const program = running.get(id);
      running.delete(id);
      program?.stop();
      program?.over();
    },
    report: async (session) => {
      const report = await guard.report(session);
      // The oldest came first; the list has the newest on top.
      return counted({ ...report, changes: report.changes.slice(Math.max(0, report.changes.length - done)) });
    },
    onSession: (listener) => {
      listeners.add(listener);
      const stop = guard.onSession(listener);
      return () => {
        listeners.delete(listener);
        stop();
      };
    },
  };
}
