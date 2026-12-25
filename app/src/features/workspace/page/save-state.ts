// How each open page's saves stand, for the status bar, the tab and whatever
// waits until everything is saved (an automatic "Get latest"). It is kept by
// path, and a page's path changes while it is open: a draft becomes its page, a
// page is renamed or moved. What was said under the old path goes then, and
// what a page said goes when it ends with nothing left to write: a state nobody
// takes back would say "Saving…" until the app is started again.

import { useShell } from "../../../lib/store";
import type { SaveState } from "./page-session";
import { settleNotSaved } from "./save-notice";

/** Who said the state that stands at each path: two panes can show one page, and only the one still writing takes its state back. */
const said = new Map<string, object>();

export interface SaveStates {
  /** The page's saves stand so now, at the path it has now. */
  say(state: SaveState): void;
  /** Nothing of it is left to write, or its page is gone. */
  end(): void;
}

/** What says how one page's saves stand; `path` answers where the page is at that moment. */
export function saveStates(path: () => string): SaveStates {
  const me = {};
  let at: string | null = null;
  const end = () => {
    if (at !== null && said.get(at) === me) {
      said.delete(at);
      useShell.getState().setSaveState(at, "saved");
      settleNotSaved();
    }
    at = null;
  };
  return {
    say(state) {
      const now = path();
      if (state === "saved" || at !== now) end();
      if (state === "saved") return;
      at = now;
      said.set(now, me);
      useShell.getState().setSaveState(now, state);
    },
    end,
  };
}
