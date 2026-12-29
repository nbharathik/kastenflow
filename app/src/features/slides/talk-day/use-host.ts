// One window for a talk, however many lists of decks are on the screen: the first that is there shows it.

import { useEffect, useId, useSyncExternalStore } from "react";

let hosts: readonly string[] = [];
const listeners = new Set<() => void>();
const set = (next: readonly string[]) => {
  hosts = next;
  for (const listener of [...listeners]) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useFirstHost(): boolean {
  const id = useId();
  useEffect(() => {
    set([...hosts, id]);
    return () => set(hosts.filter((each) => each !== id));
  }, [id]);
  return useSyncExternalStore(subscribe, () => hosts[0] === id);
}
