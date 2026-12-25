import { lazy, Suspense, useEffect } from "react";

import { useInsertSlides } from "./insert-slides";

const InsertSlides = lazy(() => import("./InsertSlides"));

/** The finder over a deck's editor, when it was asked for from there. */
export function InsertSlidesHost({ path }: { path: string }) {
  const into = useInsertSlides((s) => (s.into?.path === path ? s.into : null));
  // A finder left open when the deck is closed goes with it.
  useEffect(() => () => void (useInsertSlides.getState().into?.path === path && useInsertSlides.getState().close()), [path]);
  return into ? (
    <Suspense fallback={null}>
      <InsertSlides into={into} />
    </Suspense>
  ) : null;
}
