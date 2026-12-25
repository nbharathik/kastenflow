// The open button, mounted once in the shell. Its code loads in a quiet
// moment after the vault is open, and not at all while the setting is off.

import { lazy, Suspense, useEffect, useState } from "react";

import { usePrefs } from "../../features/workspace/prefs";
import { useWorkspace } from "../../features/workspace/store";

const OpenButtonHost = lazy(() => import("./OpenButtonHost"));

export function OpenButton() {
  const wanted = usePrefs((s) => s.openButton);
  const ready = useWorkspace((s) => s.ready);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!ready || !wanted || quiet) return;
    const start = () => setQuiet(true);
    if (typeof window.requestIdleCallback === "function") {
      const asked = window.requestIdleCallback(start, { timeout: 3000 });
      return () => window.cancelIdleCallback(asked);
    }
    const timer = setTimeout(start, 500);
    return () => clearTimeout(timer);
  }, [ready, wanted, quiet]);
  if (!ready || !wanted || !quiet) return null;
  return (
    <Suspense fallback={null}>
      <OpenButtonHost />
    </Suspense>
  );
}
