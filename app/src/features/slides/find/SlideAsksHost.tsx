import { lazy, Suspense } from "react";

import { useSlideAsk } from "./asks";

const SlideAsks = lazy(() => import("./SlideAsks"));

/** The dialogs about slides, once one is asked for. */
export function SlideAsksHost() {
  const asked = useSlideAsk((s) => s.ask !== null);
  return asked ? (
    <Suspense fallback={null}>
      <SlideAsks />
    </Suspense>
  ) : null;
}
