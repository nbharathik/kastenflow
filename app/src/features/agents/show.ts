// Asks the Agents view to show one agent's work: a link beside something an
// agent wrote, a toast's button. A view already open takes it at once; one
// about to open takes it when it mounts.

import { useEffect, useRef } from "react";

import { useWorkspace, type OpenHow } from "../workspace/store";

type Listener = (session: string) => void;

let pending: string | null = null;
const listeners = new Set<Listener>();

/** Opens the Agents view, with `session` open when it names one. */
export function showAgent(session: string | null = null, how: OpenHow = "here"): void {
  pending = session;
  useWorkspace.getState().go({ view: "agents" }, how);
  if (session === null || listeners.size === 0) return;
  for (const listener of listeners) listener(session);
  pending = null;
}

/** Lets the view take requests: the one waiting, then each new one. */
export function useAgentRequests(onSession: Listener): void {
  const handler = useRef(onSession);
  useEffect(() => {
    handler.current = onSession;
  }, [onSession]);
  useEffect(() => {
    const listener: Listener = (session) => handler.current(session);
    if (pending !== null) {
      listener(pending);
      pending = null;
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}
