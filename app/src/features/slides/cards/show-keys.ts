// P presents the deck the keys are on and R rehearses it. They are letters, so they go with the setting for single-letter keys.

import { useEffect } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../../lib/keys";
import type { ListKeys } from "../../../ui/useListKeys";
import { usePrefs } from "../../workspace/prefs";
import { presentDeckAt, rehearseDeck } from "./deck-show";

/** What P or R asks for; null for another key, or with a modifier. */
export function showKey(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat">): "present" | "rehearse" | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !usePrefs.getState().singleKeys) return null;
  const key = event.key.toLowerCase();
  return key === "p" ? "present" : key === "r" ? "rehearse" : null;
}

/** The two keys for a list of decks: with the focus in it, and for the page's main list also while nothing has the focus. */
export function useShowKeys(keys: ListKeys): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const asked = showKey(event);
      const { current } = keys.state;
      if (!asked || current === null || !freeKey(event) || !keys.el) return;
      const target = event.target as Element;
      const free = keys.options.main === true && target === document.body && !modalOpen() && inFocusedPane(keys.el);
      if (!free && !(keys.el.contains(target) && !target.closest('[role="menu"], [role="dialog"]'))) return;
      event.preventDefault();
      void (asked === "present" ? presentDeckAt(current) : rehearseDeck(current));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys]);
}
