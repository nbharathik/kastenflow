// The window's quiet teacher of keys: the card after G, and the count behind
// the line that names a key.

import { lazy, Suspense, useEffect } from "react";

import { endGo, useGo } from "./go";
import { watchMouse } from "./mouse-count";

const GoCard = lazy(() => import("./GoCard").then((m) => ({ default: m.GoCard })));

export function KeyHints() {
  const card = useGo((s) => s.card);
  useEffect(() => {
    const stop = watchMouse();
    return () => {
      stop();
      endGo();
    };
  }, []);
  return card ? (
    <Suspense fallback={null}>
      <GoCard />
    </Suspense>
  ) : null;
}
