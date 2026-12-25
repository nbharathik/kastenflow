// A failure that has no screen of its own is said in a notice, never dropped.
// `said("Could not open the link")` is a catch handler; `copyOrSay` copies and
// says so when the computer refuses. Work no one asked for (a backend told the
// window moved, a preview that failed to draw) keeps its own quiet catch with
// the reason written beside it.

import { useWorkspace } from "../features/workspace/store";

/** The reason in an error, when it is a short sentence worth showing; a longer one is for "Details". */
function reasonOf(err: unknown): { short: string; long?: string } {
  const text = (err instanceof Error ? err.message : typeof err === "string" ? err : "").trim();
  const one = text.split("\n")[0] ?? "";
  const short = one && one.length <= 120 ? `: ${one.replace(/[.\s]+$/, "")}` : "";
  return { short, long: short && one === text ? undefined : text || undefined };
}

/** A catch handler that says `what` failed, with the reason: beside it when short, else under "Details". The notice
 * stays until it is closed; give `again` where trying once more makes sense ("Try again"). */
export function said(what: string, again?: () => unknown): (err: unknown) => void {
  return (err) => {
    const { short, long } = reasonOf(err);
    useWorkspace.getState().toast(`${what}${short}`, { failed: true, again, details: long });
  };
}

/** Puts `text` on the clipboard; says "Could not copy …" when it cannot. */
export async function copyOrSay(text: string, what = "that"): Promise<boolean> {
  try {
    if (!navigator.clipboard) throw new Error("No clipboard here");
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    useWorkspace.getState().toast(`Could not copy ${what}`, "failed");
    return false;
  }
}
