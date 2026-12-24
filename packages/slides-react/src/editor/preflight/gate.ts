// Asking before going on. An export first has the deck checked; when the check finds nothing to look at it goes on at once and the person
// sees nothing, and when it finds something the preflight dialog says what, with a way to go on anyway. The same dialog looks a deck over
// before a talk, when the person asks for that: presenting itself never waits for a check.

import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { runPreflight } from "./preflight.ts";
import type { PreflightFormat, PreflightOptions, PreflightReport } from "./types.ts";

/** What the preflight dialog is asked: what was found, and what to do if the person goes on. */
export interface Ask {
  format: PreflightFormat;
  report: PreflightReport;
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
 * Checks the deck for `format`, then goes on (`go`) at once when there is nothing to look at, or opens the preflight dialog when there is. A
 * check that itself fails never stops the person: it goes on.
 */
export async function checkThen(session: EditorSession, ui: EditorUi, format: ExportCheck, go: () => void): Promise<void> {
  let report: PreflightReport;
  try {
    report = essential(await runPreflight(session, session.host, format, ON_THE_WAY_OUT));
  } catch {
    go();
    return;
  }
  if (report.errors.length === 0) {
    go();
    return;
  }
  asks.set(ui, { format, report, verb: "Export", proceed: go });
  ui.openDialog("preflight");
}

/**
 * Looks the deck over for a talk, because the person asked: the dialog says what is missing, or that nothing is, can look at the web
 * addresses too, and starts the talk from there.
 */
export async function checkShow(session: EditorSession, ui: EditorUi): Promise<void> {
  try {
    const report = await runPreflight(session, session.host, "present", ON_THE_WAY_OUT);
    asks.set(ui, { format: "present", report, verb: "Present", proceed: () => ui.actions.present?.("start") });
    ui.openDialog("preflight");
  } catch (error) {
    session.host.notify?.(`The deck could not be checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}
