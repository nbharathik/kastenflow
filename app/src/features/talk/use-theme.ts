// The slide engine and the theme of a talk, loaded for as long as its slides show.

import type { TalkMaker } from "@kasten-slides/wasm";
import { useCallback, useEffect, useState } from "react";

import { useKept } from "../../lib/use-kept";
import type { VaultClient } from "../../lib/vault/types";
import { type LoadedTheme, loadTheme, makerFor } from "./theme";

export interface TalkEngine {
  /** Null while it loads; the one before stays until the next is ready. */
  theme: LoadedTheme | null;
  maker: TalkMaker | null;
  /** Why there are no slides, in words. */
  problem: string | null;
  retry(): void;
}

const words = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function useTalkEngine(client: VaultClient, wanted: string | undefined): TalkEngine {
  const [theme, setTheme] = useState<LoadedTheme | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let gone = false;
    loadTheme(client, wanted).then(
      (next) => {
        if (gone) return;
        setProblem(null);
        // The same look again (the page is shown once more) keeps what was made with it.
        setTheme((was) => (was && was.name === next.name && was.template === next.template ? was : next));
      },
      (err: unknown) => !gone && setProblem(words(err)),
    );
    return () => {
      gone = true;
    };
  }, [client, wanted, tries]);

  const held = useKept<{ maker: TalkMaker | null; problem: string | null }>(
    () => {
      if (!theme) return { maker: null, problem: null };
      try {
        return { maker: makerFor(theme), problem: null };
      } catch (err) {
        return { maker: null, problem: words(err) };
      }
    },
    ({ maker }) => maker?.dispose(),
    [theme, tries],
  );
  const retry = useCallback(() => {
    setProblem(null);
    setTries((n) => n + 1);
  }, []);
  return { theme, maker: held?.maker ?? null, problem: problem ?? held?.problem ?? null, retry };
}
