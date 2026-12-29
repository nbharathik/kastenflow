// The widget's text as it is shown. A change shows in the same drawing and
// goes to the host after it; what comes back from the host is then no news.

import { useMemo, useReducer, useRef } from "react";

import { change } from "../model/change";
import type { WidgetHost } from "./host";

interface Kept {
  /** What the host last gave. */
  given: string;
  /** The text with every change made here. */
  text: string;
  /** The texts the host has been asked for and has not given back yet. */
  sent: string[];
}

/** Takes in what the host gives: an answer to a change made here is nothing new, everything else counts. */
function take(kept: Kept, source: string): void {
  if (kept.given === source) return;
  kept.given = source;
  const at = kept.sent.lastIndexOf(source);
  kept.sent = at < 0 ? [] : kept.sent.slice(at + 1);
  if (kept.sent.length === 0) kept.text = source;
}

export function useSource(source: string, outer: WidgetHost): { text: string; host: WidgetHost } {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const ref = useRef<Kept | null>(null);
  const kept = (ref.current ??= { given: source, text: source, sent: [] });
  take(kept, source);

  const { place, editable, pagePath, fills, settings } = outer;
  const host = useMemo<WidgetHost>(() => {
    const send = (text: string) => {
      kept.text = text;
      kept.sent.push(text);
      redraw();
    };
    return {
      place,
      editable,
      pagePath,
      fills,
      settings,
      pageBody: () => outer.pageBody(),
      source: () => outer.source(),
      change(path, changes, how) {
        if (!editable) return;
        const text = change(kept.text, path, changes);
        if (text === kept.text) return;
        send(text);
        outer.change(path, changes, how);
      },
      replace(text) {
        if (!editable || text === kept.text) return;
        send(text);
        outer.replace(text);
      },
    };
  }, [kept, outer, place, editable, pagePath, fills, settings]);

  return { text: kept.text, host };
}
