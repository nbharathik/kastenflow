// Notices what the person works on (worked.ts). Writing: whatever says that it
// has edits waiting (a page, a deck, a whiteboard; what comes from elsewhere
// says no such thing). Reading: what is in front for a whole minute, while the
// window is, and with a hand on the mouse or the keys now and then.

import { useShell } from "../../lib/store";
import { startInterval } from "../../lib/use-interval";
import { usePeek } from "../peek/store";
import { isDraft } from "./drafts";
import { pageFor, pageView } from "./page/open-page";
import { useWorkspace } from "./store";
import { workedOn, type WorkedPlace } from "./worked";

/** Read this long, it counts. */
export const READ_MS = 60_000;
/** How often what is in front is looked at. */
export const LOOK_MS = 5_000;
/** Without a hand on anything for this long, nobody is reading. */
export const AWAY_MS = 90_000;

/** What can be gone on with: a page or another file, not a view, a tag or an unsaved draft. */
const counts = (path: string) => !path.startsWith("#") && !isDraft(path) && !path.startsWith("templates/") && path.includes("/");

/** Where the open page at `path` stands now. */
export function placeNow(path: string): WorkedPlace | undefined {
  const session = pageFor(path);
  const view = session && pageView(session);
  if (!view) return undefined;
  const { caret, scroll, into, heading, line } = view;
  return { caret, scroll, ...(into === undefined ? {} : { into }), heading: heading ?? null, line: line ?? null };
}

/** The thing in front of the person: the page shown beside or over the view, else the tab's own. */
const inFront = (): string | null => usePeek.getState().peek?.path ?? useWorkspace.getState().place.path ?? null;

/** Starts noticing; returns how to stop. Once for the window. */
export function watchWork(): () => void {
  const stopEdits = useShell.subscribe((now, before) => {
    if (now.saveStates === before.saveStates) return;
    for (const [path, state] of Object.entries(now.saveStates)) {
      if (state === "edited" && before.saveStates[path] !== "edited" && counts(path)) workedOn(path, "wrote", placeNow(path));
    }
  });

  let path: string | null = null;
  let read = 0;
  let hand = Date.now();
  const moved = () => void (hand = Date.now());
  const heard = ["pointermove", "wheel", "keydown", "pointerdown"] as const;
  for (const type of heard) window.addEventListener(type, moved, { capture: true, passive: true });
  const stopLooks = startInterval(() => {
    const now = inFront();
    if (now !== path) [path, read] = [now, 0];
    if (path === null || !counts(path) || document.hidden || !document.hasFocus() || Date.now() - hand > AWAY_MS) return;
    read += LOOK_MS;
    if (read < READ_MS) return;
    read = 0;
    workedOn(path, "read", placeNow(path));
  }, LOOK_MS);
  return () => {
    stopEdits();
    stopLooks();
    for (const type of heard) window.removeEventListener(type, moved, { capture: true });
  };
}
