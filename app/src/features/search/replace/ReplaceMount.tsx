// Stands in the shell and loads the "Replace in many pages" dialog when it is asked for.

import { lazy, Suspense } from "react";

import { useReplaceMany } from "./replace-state";

const ReplaceDialog = lazy(() => import("./ReplaceDialog"));

export function ReplaceMount() {
  const request = useReplaceMany((s) => s.request);
  if (!request) return null;
  return (
    <Suspense fallback={null}>
      <ReplaceDialog scope={request.scope} />
    </Suspense>
  );
}
