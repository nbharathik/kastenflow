// Asking before going on. An export first has the deck checked; when the check finds nothing to look at it goes on at once and the person
// sees nothing, and when it finds something the preflight dialog says what, with a way to go on anyway. The same dialog looks a deck over
// before a talk, when the person asks for that: presenting itself never waits for a check.

import type { ExportJob } from "../../export/job.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { runPreflight } from "./preflight.ts";
import type { PreflightFormat, PreflightOptions, PreflightReport } from "./types.ts";

/** What the preflight dialog is asked: what was found, and what to do if the person goes on. */
export interface Ask {
  format: PreflightFormat;
  /** What the check found, or the check itself while it still goes on. */
  report: PreflightReport | Promise<PreflightReport>;
  /** What the person is about to do, in a word. */
  verb: "Export" | "Present";
  proceed(): void;
}

const asks = new WeakMap<EditorUi, Ask>();

/** The question the preflight dialog is open on, if any. */
export const askOf = (ui: EditorUi): Ask | undefined => asks.get(ui);

/** Forgets the question: the dialog closed. */
export function dropAsk(ui: EditorUi): void {
  asks.delete(ui);
}

/** What a check on the way out looks at: what the host holds. The lint of the whole deck is left to the Lint dialog. */
const ON_THE_WAY_OUT: PreflightOptions = { lint: false };

/**
 * What is worth stopping an export for: a picture that would be missing from the file. Everything else (tidiness, links, what a
 * format cannot keep) was a long list nobody could act on while exporting, so it is not shown.
 */
export function essential(report: PreflightReport): PreflightReport {
  return { ...report, errors: report.errors.filter((issue) => issue.rule === "missing-image"), warnings: [], reductions: [], unchecked: [] };
}

/** The formats a check comes before; a talk is looked over only when asked (`checkShow`). */
export type ExportCheck = Exclude<PreflightFormat, "present">;

/**
 * Checks the deck for `format`, and answers whether the person has to be asked first: then the preflight dialog is open, and does `go` when
 * they go on. False when there is nothing to look at, and for a check that itself fails, which never stops the person. It is a part of the
 * export (`job`), and ends with it.
 */
export async function asksFirst(session: EditorSession, ui: EditorUi, format: ExportCheck, go: () => void, job: ExportJob = {}): Promise<boolean> {
  let report: PreflightReport;
  try {
    report = essential(await runPreflight(session, session.host, format, { ...ON_THE_WAY_OUT, job }));
  } catch {
    job.signal?.throwIfAborted();
    return false;
  }
  if (report.errors.length === 0) return false;
  asks.set(ui, { format, report, verb: "Export", proceed: go });
  ui.openDialog("preflight");
  return true;
}

/** Most decks are looked over sooner than this, and their dialog comes with its answer; for one with large pictures it opens and waits. */
const SOON_MS = 150;

/**
 * Looks the deck over for a talk, because the person asked: the dialog says what is missing, or that nothing is, can look at the web
 * addresses too, and starts the talk from there.
 */
export async function checkShow(session: EditorSession, ui: EditorUi): Promise<void> {
  const looking = runPreflight(session, session.host, "present", { ...ON_THE_WAY_OUT, animations: true });
  const soon = new Promise<null>((resolve) => setTimeout(resolve, SOON_MS, null));
  // One that failed is given to the dialog too, which says why.
  const report = (await Promise.race([looking, soon]).catch(() => null)) ?? looking;
  asks.set(ui, { format: "present", report, verb: "Present", proceed: () => ui.actions.present?.("start") });
  ui.openDialog("preflight");
}
