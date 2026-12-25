// The content of the panel's open tab: loaded when the tab is first opened,
// and drawn once what it shows has been read. Until then the tab before it
// stays, so the panel neither flashes nor fills in piece by piece.

import { startTransition, useEffect, useReducer, useRef, useState } from "react";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import type { PanelTab } from "./panel-store";
import type { PanelTabEntry, PanelTabView } from "./tabs";

/** The longest a tab's content waits for what it shows; what comes later is drawn when it comes. */
export const GATHER_MS = 150;

/** The tabs opened so far in this window. */
const loaded = new Map<PanelTab, PanelTabView>();

const within = (ms: number, wait: Promise<unknown>) =>
  new Promise<void>((resolve) => {
    const done = () => resolve();
    const timer = setTimeout(done, ms);
    // What cannot be read is said by the content itself.
    wait.then(done, done).finally(() => clearTimeout(timer));
  });

export interface TabContent {
  /** The tab whose content is drawn: the one before, while the open one is being read. */
  shown: { id: PanelTab; view: PanelTabView } | null;
  error: unknown;
  retry: () => void;
}

export function useTabView(entry: PanelTabEntry, client: VaultClient, note: NoteMeta): TabContent {
  const { id } = entry;
  const latest = useRef(note);
  latest.current = note;
  const [shown, setShown] = useState<TabContent["shown"]>(() => {
    const view = loaded.get(id);
    return view && (view.gathered?.(client, note) ?? true) ? { id, view } : null;
  });
  const [failed, setFailed] = useState<{ id: PanelTab; error: unknown } | null>(null);
  const [round, retry] = useReducer((n: number) => n + 1, 0);
  const drawn = useRef<PanelTab | null>(null);
  drawn.current = shown?.id ?? null;

  useEffect(() => {
    if (drawn.current === id) return;
    let live = true;
    const open = async () => {
      const view = loaded.get(id) ?? (await entry.load!());
      loaded.set(id, view);
      if (live && view.gather && !view.gathered?.(client, latest.current)) await within(GATHER_MS, view.gather(client, latest.current));
      // After the press has been drawn: a long tab must not hold up its line.
      if (live) startTransition(() => setShown({ id, view }));
    };
    setFailed(null);
    open().catch((error: unknown) => live && setFailed({ id, error }));
    return () => {
      live = false;
    };
  }, [id, entry, client, round]);

  return { shown, error: failed?.id === id ? failed.error : null, retry };
}
