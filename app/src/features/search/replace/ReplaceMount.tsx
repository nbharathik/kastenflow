// Stands in the shell and loads the "Replace in many pages" dialog when it is asked for.

import { lazy, Suspense } from "react";

import { useReplaceMany } from "./replace-state";

const ReplaceDialog = lazy(() => import("./ReplaceDialog"));

export function ReplaceMount() {
  const request = useReplaceMany((s) => s.request);
  const close = useReplaceMany((s) => s.close);
  if (!request) return null;
  return (
    <Suspense fallback={null}>
      <ReplaceDialog scope={request.scope} onClose={close} />
    </Suspense>
  );
}
