// The vault's animations and where each is used, for the lists that show them. They are read again when a file of one changes, and
// the uses also when a page, a deck or a board does.

import { isAnimationPath } from "@kasten-slides/animation/file";
import { useCallback, useEffect, useState } from "react";

import type { AnimationInfo } from "../../../lib/vault/animation-types";
import type { AssetUsage } from "../../../lib/vault/asset-types";
import { useBoards } from "../../boards/store";
import { onAssetFiles } from "../../slides/events";
import { useDecks } from "../../slides/store";
import { useWorkspace } from "../../workspace/store";

/** How long after a change the vault is asked again: a run of changes is one question. */
const LATER = 300;
const byTitle = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Every animation, by title. Null until the first answer; `problem` says why there is none. */
export function useAnimations(): { list: AnimationInfo[] | null; problem: string | null; again: () => void } {
  const client = useWorkspace((s) => s.client);
  const [list, setList] = useState<AnimationInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const again = useCallback(() => setAsked((n) => n + 1), []);
  useEffect(() => {
    if (!client) return;
    let gone = false;
    client.animations().then(
      (found) => {
        if (gone) return;
        setList([...found].sort((a, b) => byTitle.compare(a.title, b.title) || a.path.localeCompare(b.path)));
        setProblem(null);
      },
      (err: unknown) => !gone && setProblem(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      gone = true;
    };
  }, [client, asked]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onAssetFiles((paths) => {
      if (!paths.some(isAnimationPath)) return;
      clearTimeout(timer);
      timer = setTimeout(again, LATER);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [again]);
  return { list, problem, again };
}

/** Where each file of assets/ is used, by path; null until it is known. */
export function useUses(list: readonly AnimationInfo[] | null): Record<string, AssetUsage> | null {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const decks = useDecks((s) => s.list);
  const boards = useBoards((s) => s.list);
  const [uses, setUses] = useState<Record<string, AssetUsage> | null>(null);
  const waits = uses !== null;
  useEffect(() => {
    if (!client || !list) return;
    let gone = false;
    const timer = setTimeout(
      () =>
        client.assetsUsage().then(
          (found) => !gone && setUses(found),
          // The list works without: it then says nothing about where they are used.
          () => {},
        ),
      waits ? LATER : 0,
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [client, list, notes, decks, boards, waits]);
  return uses;
}
