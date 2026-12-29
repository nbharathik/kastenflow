// The host of a widget that no page keeps yet: what is changed in it stays
// here, and goes along when it is taken.

import { useEffect, useMemo, useRef } from "react";

import { change } from "../model/change";
import type { WidgetHost } from "../view/host";

interface Around {
  editable: boolean;
  /** The page it would go to, for a question about `this` page. */
  pagePath?: string | null;
  pageBody?(): string;
}

export function useLocalHost(source: string, onSource: (source: string) => void, { editable, pagePath = null, pageBody }: Around): WidgetHost {
  const now = useRef({ source, onSource, pageBody });
  useEffect(() => {
    now.current = { source, onSource, pageBody };
  });
  return useMemo(() => {
    // Two changes in one event build on each other, before anything is drawn again.
    const put = (next: string) => {
      if (next === now.current.source) return;
      now.current.source = next;
      now.current.onSource(next);
    };
    return {
      place: "chat",
      editable,
      pagePath,
      pageBody: () => now.current.pageBody?.() ?? "",
      change: (path, changes) => put(change(now.current.source, path, changes)),
      source: () => now.current.source,
      replace: put,
    };
  }, [editable, pagePath]);
}
