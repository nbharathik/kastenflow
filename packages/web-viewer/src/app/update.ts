// The service worker keeps the page itself, so that it opens at once and
// without a connection. A new version waits until the person says so: a page
// never changes under somebody who is typing.

import { useEffect, useState } from "react";

import { script } from "./trusted";

let ready: ServiceWorker | null = null;
const listeners = new Set<() => void>();
const tell = (worker: ServiceWorker | null) => {
  ready = worker;
  listeners.forEach((listener) => listener());
};

/** Starts the service worker; called once the page stands. */
export async function keepPage(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const had = navigator.serviceWorker.controller !== null;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had || reloading) return;
    reloading = true;
    location.reload();
  });
  const kept = await navigator.serviceWorker.register(script("./sw.js"), { scope: "./", updateViaCache: "none" });
  const look = (worker: ServiceWorker | null) => {
    if (!worker) return;
    const settled = () => worker.state === "installed" && navigator.serviceWorker.controller && tell(worker);
    settled();
    worker.addEventListener("statechange", settled);
  };
  look(kept.waiting);
  look(kept.installing);
  kept.addEventListener("updatefound", () => look(kept.installing));
  // A page left open for days still hears of a new version.
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void kept.update().catch(() => undefined));
}

/** Takes the new version in; null while there is none. */
export function usePageUpdate(): (() => void) | null {
  const [worker, setWorker] = useState(ready);
  useEffect(() => {
    const listener = () => setWorker(ready);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  return worker && (() => worker.postMessage("take over"));
}
