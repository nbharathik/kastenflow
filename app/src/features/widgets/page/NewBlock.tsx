// "/ask for a block" in a page: the box to ask in, where the block will stand.
// The page changes only when the block is taken.

import { useMemo } from "react";

import type { AskBlockSpec } from "../../pages/editor/links";
import { AskBlock } from "../ask/AskBlock";
import type { WidgetHost } from "../view/host";

export function NewBlock({ spec, path, title }: { spec: AskBlockSpec; path: string | null; title: string }) {
  // Nothing is in the page yet, so there is nothing to write: what is tried out in the answer is the panel's own.
  const host = useMemo<WidgetHost>(() => ({ place: "chat", editable: true, pagePath: path, pageBody: spec.body, change: () => {}, source: () => "", replace: () => {} }), [path, spec]);
  return <AskBlock host={host} page={{ title, before: spec.before, after: spec.after }} onTake={spec.take} onClose={spec.close} />;
}
