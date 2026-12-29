// The automations in the window: one list for the view, the Inbox and Home.
// It is read when a part that shows it opens, and again whenever a file or a
// run changes. While nothing shows it nothing is read.

import { useEffect } from "react";
import { create } from "zustand";

import type { VaultClient } from "../../lib/vault/types";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import type { Automation } from "./types";

interface AutomationsState {
  /** Null until the first answer. */
  list: Automation[] | null;
  error: string | null;
  /** The vault the list is of. */
  client: VaultClient | null;
  /** Counts the changes heard, for what reads runs beside the list. */
  turn: number;
}

const NOTHING: AutomationsState = { list: null, error: null, client: null, turn: 0 };
export const useAutomationStore = create<AutomationsState>(() => NOTHING);

/** By name, "Review 2" before "Review 10". */
const ORDER = new Intl.Collator(undefined, { numeric: true });

/** Reads started; only the latest one's answer counts. */
let reads = 0;

export async function loadAutomations(): Promise<void> {
  const { client } = useWorkspace.getState();
  const read = ++reads;
  if (useAutomationStore.getState().client !== client) useAutomationStore.setState({ ...NOTHING, client });
  if (!client) return;
  try {
    const list = (await client.automations()).sort((a, b) => ORDER.compare(a.title, b.title));
    if (read === reads) useAutomationStore.setState((s) => ({ list, error: null, turn: s.turn + 1 }));
  } catch (err) {
    if (read === reads) useAutomationStore.setState((s) => ({ error: message(err), turn: s.turn + 1 }));
  }
}

// Several parts may show it at once; they share one listener, of the vault that is open.
let users = 0;
let heard: { client: VaultClient; stop: () => void } | null = null;

function listenTo(client: VaultClient | null): void {
  if (heard?.client === client) return;
  heard?.stop();
  heard = client && { client, stop: client.onAutomationsChanged(() => void loadAutomations()) };
}

export function useAutomations(): Pick<AutomationsState, "list" | "error" | "turn"> {
  const client = useWorkspace((s) => s.client);
  const state = useAutomationStore();
  useEffect(() => {
    users++;
    listenTo(client);
    void loadAutomations();
    return () => {
      if (--users === 0) listenTo(null);
    };
  }, [client]);
  return state.client === client ? state : NOTHING;
}

/** The automations with results that wait for a look. */
export const waitingOf = (list: readonly Automation[] | null): Automation[] => (list ?? []).filter((one) => one.waiting > 0);
