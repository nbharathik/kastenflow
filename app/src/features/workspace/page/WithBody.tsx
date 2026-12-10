import type { ReactNode } from "react";

import { useBody, type BodyStore } from "./use-page-editor";

/** Gives `children` the page's text as typed and draws again with it, so that only what reads the text
 * (the section strip, the comments, a side panel) draws again as the person types, never the page around it. */
export function WithBody({ store, children }: { store: BodyStore; children: (body: string) => ReactNode }) {
  return <>{children(useBody(store, true))}</>;
}
