// The plain words smart pages use in the app's own chrome (not the page's).

/** An agent's client name as a person reads it: "claude-code" is "Claude Code". */
export function clientWords(client: string): string {
  const words = client
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.length > 0 ? words.join(" ") : "an agent";
}

/** The sentence an agent-made page waits behind. */
export const allowLine = (madeBy: string) => `Made by ${clientWords(madeBy)}`;

/** The same, when History is off and nothing says who made the page. */
export const UNKNOWN_MAKER_LINE = "Not known who made this";

/** The sentence a page waits behind when its code came with a sync, an import or another program. */
export const ELSEWHERE_LINE = "The code of this page is not from this computer";

/** Added to that: why it asks, whoever the page says made it. */
export const ELSEWHERE_NOTE = "It came with a sync, an import or another program, and a name in its history does not prove who wrote it.";

/** What "Allow to run" means, in plain words: it covers the page's code as it is now, not what an agent makes of it later. */
export const ALLOW_NOTE =
  "It has not run yet. It runs in a closed-off area, and it can read and change your notes only the way an agent can, under the same rules. Allowing covers its code as it is now. If somebody else changes the code later, you are asked again.";

/** The sentence a page waits behind when its code is not what the person allowed. */
export const CHANGED_LINE = "Its code changed since you allowed it";

/** What to do about that. */
export const CHANGED_NOTE = "It is stopped until you allow the new code. See what changed first.";

/** Added when History is off: why nobody can tell who made the page. */
export const UNKNOWN_MAKER_NOTE = "History is off, so KastenFlow cannot tell who made it. Turn History on in Settings to see that.";

/** Added to the unknown maker's note when the page was written as plain files and History is on. */
export const WRITTEN_OUTSIDE_NOTE = "It was written outside KastenFlow, so KastenFlow cannot tell who made it.";

/** The sentence every page of a vault waits behind until this computer has been told they may run. */
export const VAULT_LINE = "This vault has pages that run code. Allow them on this computer?";

/** What that click covers, in plain words. */
export const VAULT_NOTE =
  "A vault that someone sent you or a sync can switch smart pages on by itself, so none of its pages has run yet. Allowing covers this vault on this computer, once. A page an agent made can still ask again.";

/** Shown where a page would be, while smart pages are turned off. */
export const OFF_LINE = "Smart pages are off";

/** The same, when it is the page's project that turned them off. */
export const OFF_PROJECT_LINE = "Smart pages are off in this project";

/** Why a page with no view shows nothing, and what to do. */
export const NO_VIEW_LINE = "This smart page has no view yet. Ask an agent to build one, or read its notes.";

/** What ticking "Allow pictures from the web" means, in plain words. */
export const PICTURES_WARNING =
  "A picture's address can carry what the page has read, to any site. Allow this only for a page whose code you trust. It stays on only until the page's files change.";

/** What screen readers hear while a page starts, and everybody after a moment. */
export const LOADING_LINE = "Loading this page";
/** A page that takes much longer than it should. */
export const STARTING_LINE = "Still starting";

/** Why a page is not running, and what can be done. */
export const STOPPED_LINE = "Stopped because it kept starting over";
export const LEFT_LINE = "Stopped because it tried to open another address";
/** The same for the log of errors, which an agent that mends the page reads. */
export const LEFT_REPORT = "The page tried to open another address and was stopped. A page can load only its own files; use kasten.open(...) to open a note.";
export const REFUSED_LINE = "This system would not show the page";
export const STOPPED_BY_YOU_LINE = "Stopped";
export const UNFINISHED_LINE = "It did not finish starting last time";
export const UNFINISHED_NOTE = "Its code may be stuck and could freeze the window, so it was not started again by itself.";
export const FAILED_LINE = "This page could not be started";
export const NEEDS_APP_LINE = "Smart pages open in the KastenFlow app.";

/** The sentence of a failure, whatever was thrown. */
export function failureWords(err: unknown, fallback = "That did not work."): string {
  if (typeof err === "string" && err) return err;
  const said = (err as { message?: unknown } | null | undefined)?.message;
  return typeof said === "string" && said ? said : fallback;
}
