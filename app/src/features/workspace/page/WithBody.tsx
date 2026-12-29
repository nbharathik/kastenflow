import { useMemo, type ReactNode } from "react";

import { useSettled } from "../../../lib/use-settled";
import { useBody, type BodyStore } from "./use-page-editor";

/** Gives `children` the page's text and draws again with it, so that only what reads the text (the section strip, the
 * comments, a side panel) draws again as it changes, never the page around it. Each of them looks at the whole page, so
 * they get it once the typing pauses. */
export function WithBody({ store, children }: { store: BodyStore; children: (body: string) => ReactNode }) {
  const body = useSettled(useBody(store, true));
  return useMemo(() => children(body), [children, body]);
}
