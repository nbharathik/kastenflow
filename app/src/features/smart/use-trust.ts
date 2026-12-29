// Who made a smart page and whether a person has to allow it to run, read
// from the app, and the person's "Allow to run".

import { useCallback, useEffect, useRef, useState } from "react";

import type { SmartBackend, Trust } from "./backend";
import { failureWords } from "./words";

export interface TrustState {
  /** null while the app is asked. */
  trust: Trust | null;
  /** A person's click: the app keeps it for this page. */
  allow(): Promise<void>;
  /** A person's "Try again" for a page that did not finish starting last time. */
  runAgain(): Promise<void>;
  busy: boolean;
  /** One sentence when the app could not keep the choice. */
  problem: string | null;
}

/** `pagePath` is the smart page. `active` false asks nothing (a page that is not a smart page). Asks again when `version` changes. */
export function useTrust(pagePath: string, backend: SmartBackend, active = true, version = 0): TrustState {
  const [trust, setTrust] = useState<Trust | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = useRef(pagePath);
  /** Goes up with each choice, so that an answer that was on its way when the person chose is not taken for the newer one. */
  const choices = useRef(0);

  useEffect(() => {
    if (!active) return;
    let live = true;
    const asked = choices.current;
    if (shown.current !== pagePath) {
      shown.current = pagePath;
      setTrust(null);
    }
    backend.trust(pagePath).then(
      (found) =>
        live &&
        asked === choices.current &&
        setTrust((was) => {
          // A folder that could not be read just now is no change of the code: a page that is open stays as it is.
          const next = was && found.code === "" ? { ...found, code: was.code } : found;
          return was && JSON.stringify(was) === JSON.stringify(next) ? was : next;
        }),
      // Unreadable: what was known holds. The app decides again when the page starts, and says why if it refuses.
      () => live && setTrust((was) => was ?? { madeBy: null, needsAllow: false, allowed: false }),
    );
    return () => {
      live = false;
    };
  }, [backend, pagePath, active, version]);

  const choose = useCallback(async (keep: () => Promise<unknown>, after: Partial<Trust>) => {
    setBusy(true);
    setProblem(null);
    try {
      await keep();
      choices.current += 1;
      setTrust((was) => (was ? { ...was, ...after } : was));
    } catch (err) {
      setProblem(failureWords(err));
    }
    setBusy(false);
  }, []);

  // What the person was asked about, and nothing newer.
  const stamp = trust?.stamp;
  // The click is also this computer's word for the vault's pages, so nothing of the vault waits for it again.
  const allow = useCallback(() => choose(() => backend.allowRun(pagePath, stamp), { needsAllow: false, allowed: true, vaultBlocked: false, elsewhere: false, changed: false }), [choose, backend, pagePath, stamp]);
  const runAgain = useCallback(() => choose(() => backend.runAgain?.(pagePath) ?? Promise.resolve(), { unfinished: false }), [choose, backend, pagePath]);

  return { trust, allow, runAgain, busy, problem };
}
