// What a session did, kept current for everything that shows it: read when the
// app says that a session moved and when the vault changed, at most every so
// often, so the numbers do not flicker while an agent writes.

import { useEffect } from "react";
import { create } from "zustand";

import { useRevision } from "../../workspace/revision";
import { terminalBackend } from "../backend";
import type { GuardChange, GuardReport, UndoConflict } from "../types";

/** Reports of one session are read at most this often. */
export const READ_EVERY_MS = 500;

export interface Watched {
  report: GuardReport | null;
  error: string | null;
}

const NOTHING: Watched = { report: null, error: null };
const useReports = create<Record<string, Watched>>()(() => ({}));

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Reads one session again and again while something shows it. */
class Reader {
  users = 0;
  private stops: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = -Infinity;
  /** Goes up when what is shown moved ahead of what is being read. */
  private turn = 0;
  /** Things the person does now, whose result is shown already. */
  private held = 0;

  constructor(readonly session: string) {}

  start(): void {
    this.stops = [terminalBackend().onSession(this.soon), useRevision.subscribe(this.soon)];
    this.soon();
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Reads now, or as soon as it may. */
  readonly soon = (): void => {
    if (this.timer || this.held > 0) return;
    const wait = Math.max(0, this.last + READ_EVERY_MS - performance.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.read();
    }, wait);
  };

  private async read(): Promise<void> {
    this.last = performance.now();
    const turn = ++this.turn;
    let next: Watched;
    try {
      next = { report: await terminalBackend().report(this.session), error: null };
    } catch (err) {
      next = { report: useReports.getState()[this.session]?.report ?? null, error: message(err) };
    }
    if (turn === this.turn && this.held === 0) useReports.setState({ [this.session]: next });
  }

  hold(): void {
    this.held++;
    this.turn++;
  }

  letGo(): void {
    this.held--;
    this.soon();
  }
}

const readers = new Map<string, Reader>();

/** The report of `session`, read again as things change while the component is shown. */
export function useReport(session: string | null): Watched {
  useEffect(() => {
    if (session === null) return;
    const reader = readers.get(session) ?? new Reader(session);
    readers.set(session, reader);
    if (reader.users++ === 0) reader.start();
    return () => {
      if (--reader.users > 0) return;
      reader.stop();
      readers.delete(session);
    };
  }, [session]);
  return useReports((all) => (session === null ? undefined : all[session])) ?? NOTHING;
}

/** What was read last. */
export const reportOf = (session: string): GuardReport | null => useReports.getState()[session]?.report ?? null;

/** Reads a report again, when something shows it. */
export const readAgain = (session: string): void => readers.get(session)?.soon();

/** Shows what `change` makes of the session's changes at once, does it, and then reads what came of it. */
export async function acting<T>(session: string, change: (one: GuardChange) => GuardChange, run: () => Promise<T>): Promise<T> {
  const reader = readers.get(session);
  const shown = useReports.getState()[session];
  reader?.hold();
  if (shown?.report) useReports.setState({ [session]: { ...shown, report: counted({ ...shown.report, changes: shown.report.changes.map(change) }) } });
  try {
    return await run();
  } catch (err) {
    if (shown) useReports.setState({ [session]: shown });
    throw err;
  } finally {
    reader?.letGo();
  }
}

/** The report with its numbers counted from its changes. */
export function counted(report: GuardReport): GuardReport {
  const stand = report.changes.filter((c) => !c.undone);
  return { ...report, count: stand.filter((c) => c.kind !== "putBack").length, toLookAt: stand.filter(looksOpen).length };
}

/** An outside change that nobody has answered yet. */
export const looksOpen = (change: GuardChange): boolean => change.kind === "outside" && !change.undone && !change.kept;

export interface GuardPanel {
  open: "changes" | "copy" | null;
  /** Opened by the person, so the focus goes to it. */
  asked: boolean;
  /** "Undo all" runs. */
  busy: boolean;
  /** What the last "Undo all" had to leave. */
  conflicts: UndoConflict[];
}

const CLOSED: GuardPanel = { open: null, asked: false, busy: false, conflicts: [] };
const usePanels = create<Record<string, GuardPanel>>()(() => ({}));

/** What stands beside each session's terminal. */
export const usePanel = (session: string | null): GuardPanel => usePanels((all) => (session === null ? undefined : all[session])) ?? CLOSED;
export const panelOf = (session: string): GuardPanel => usePanels.getState()[session] ?? CLOSED;
export const setPanel = (session: string, patch: Partial<GuardPanel>): void => usePanels.setState({ [session]: { ...panelOf(session), ...patch } });
