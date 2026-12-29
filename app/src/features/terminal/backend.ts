// How the window asks the app about terminals: the Tauri commands, in one
// place. In the browser preview a stand-in answers (demo/), which loads when
// the first question is asked; tests swap in their own.

import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import { inTauri } from "../../lib/api";
import type { GuardBackend } from "./guard/backend";
import type { Opened, TerminalKind } from "./types";

export interface OpenRequest {
  kind: TerminalKind;
  cols: number;
  rows: number;
  /** Work in a copy of the vault. */
  safe: boolean;
}

/** What a terminal tells while it runs. */
export interface Heard {
  output(bytes: Uint8Array): void;
  exit(code: number | null): void;
}

export interface TerminalBackend extends GuardBackend {
  open(request: OpenRequest, heard: Heard): Promise<Opened>;
  write(id: string, data: string): Promise<void>;
  resize(id: string, cols: number, rows: number): Promise<void>;
  /** So many bytes were drawn: the reader stops while too many are not. */
  ack(id: string, bytes: number): Promise<void>;
  /** Whether something other than the idle shell runs. */
  busy(id: string): Promise<boolean>;
  close(id: string): Promise<void>;
}

type Message = ArrayBuffer | Uint8Array | number[] | { exit: number | null };

/** Sorts what the channel brings into output and the end. */
export function sorted(heard: Heard): (message: Message) => void {
  return (message) => {
    if (message instanceof ArrayBuffer || message instanceof Uint8Array || Array.isArray(message)) heard.output(new Uint8Array(message));
    else heard.exit(message.exit);
  };
}

const desktop: TerminalBackend = {
  info: () => invoke("terminal_info"),
  guardPreview: () => invoke("terminal_guard_preview"),
  agree: (seen) => invoke("terminal_agree", { seen: seen ?? null }),
  guardRemove: () => invoke("terminal_guard_remove"),
  open: (request, heard) => {
    const output = new Channel<Message>();
    output.onmessage = sorted(heard);
    return invoke<Opened>("terminal_open", { ...request, output });
  },
  write: (id, data) => invoke("terminal_write", { id, data }),
  resize: (id, cols, rows) => invoke("terminal_resize", { id, cols, rows }),
  ack: (id, bytes) => invoke("terminal_ack", { id, bytes }),
  busy: (id) => invoke("terminal_busy", { id }),
  close: (id) => invoke("terminal_close", { id }),
  sessions: () => invoke("terminal_sessions"),
  report: (session) => invoke("terminal_report", { session }),
  undoAll: (session) => invoke("terminal_undo_all", { session }),
  keep: (session, commits) => invoke("terminal_keep", { session, commits }),
  copyReport: (session) => invoke("terminal_copy_report", { session }),
  copyApply: (session, picks) => invoke("terminal_copy_apply", { session, picks }),
  copyDiscard: (session) => invoke("terminal_copy_discard", { session }),
  onSession: (listener) => {
    const listening = listen("terminal-session", () => listener());
    // Without the feed the numbers follow the vault's own changes instead.
    return () => void listening.then((stop) => stop(), () => {});
  },
};

let demo: Promise<TerminalBackend> | null = null;
const demoNow = (): Promise<TerminalBackend> => (demo ??= import("./demo/backend").then((m) => m.demoBackend()));

/** Asks the stand-in, once it is loaded. */
const later =
  <A extends unknown[], R>(ask: (backend: TerminalBackend, ...args: A) => Promise<R>) =>
  (...args: A): Promise<R> =>
    demoNow().then((backend) => ask(backend, ...args));

const preview: TerminalBackend = {
  info: later((b) => b.info()),
  guardPreview: later((b) => b.guardPreview()),
  agree: later((b, seen) => b.agree(seen)),
  guardRemove: later((b) => b.guardRemove()),
  open: later((b, request: OpenRequest, heard: Heard) => b.open(request, heard)),
  write: later((b, id: string, data: string) => b.write(id, data)),
  resize: later((b, id: string, cols: number, rows: number) => b.resize(id, cols, rows)),
  ack: later((b, id: string, bytes: number) => b.ack(id, bytes)),
  busy: later((b, id: string) => b.busy(id)),
  close: later((b, id: string) => b.close(id)),
  sessions: later((b) => b.sessions()),
  report: later((b, session: string) => b.report(session)),
  undoAll: later((b, session: string) => b.undoAll(session)),
  keep: later((b, session: string, commits: string[]) => b.keep(session, commits)),
  copyReport: later((b, session: string) => b.copyReport(session)),
  copyApply: later((b, session: string, picks) => b.copyApply(session, picks)),
  copyDiscard: later((b, session: string) => b.copyDiscard(session)),
  onSession: (listener) => {
    const listening = demoNow().then((b) => b.onSession(listener));
    // The stand-in that did not load has nothing to stop.
    return () => void listening.then((stop) => stop(), () => {});
  },
};

let override: TerminalBackend | null = null;

/** Replaces how terminals are asked for (tests); null goes back to the window's own. */
export function setTerminalBackend(next: TerminalBackend | null): void {
  override = next;
}

export const terminalBackend = (): TerminalBackend => override ?? (inTauri() ? desktop : preview);
