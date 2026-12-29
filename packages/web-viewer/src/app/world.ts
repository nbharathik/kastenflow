// The real world of the page: the browser's databases, the worker, GitHub.
// Or, for the sample notes, a small made-up one that nothing leaves.

import workerAddress from "../engine/worker?worker&url";
import { LIBRARY_TABLES } from "../engine/library-tables";
import { connect } from "../engine/protocol";
import { GitHub } from "../github/client";
import { DiskStore } from "../store/idb";
import { DATABASES } from "../store/names";
import { MemoryStore, type Store } from "../store/store";
import { OWN_TABLES, Session, type News } from "./session";
import { script } from "./trusted";

/** Only a mark that this tab shows the sample notes; nothing of a person's. */
const SAMPLE = "kasten-viewer-sample";
const CHANNEL = "kasten-viewer";
export const SHARED_TABLES = ["shared"] as const;

export const connectTo = (token: string): GitHub => new GitHub({ token, fetch: (url, init) => fetch(url, init) });

export const isSample = (): boolean => {
  try {
    return sessionStorage.getItem(SAMPLE) !== null;
  } catch {
    return false;
  }
};

export function showSample(): void {
  sessionStorage.setItem(SAMPLE, "yes");
  start();
}

/** Out of the sample notes, or signed out: the page starts anew, with nothing left in its memory. */
export function leave(): void {
  try {
    sessionStorage.removeItem(SAMPLE);
  } catch {
    // A browser that keeps nothing has nothing to remove.
  }
  start();
}

function start(): void {
  history.replaceState(null, "", location.pathname);
  location.reload();
}

const worker = (name: string) => {
  const engine = new Worker(script(workerAddress), { type: "module", name });
  return Object.assign(connect(engine), { end: () => engine.terminate() });
};

/** Signing out may have been cut short: without an account, no notes stay on the device. */
async function sweep(): Promise<void> {
  const there = await indexedDB.databases?.();
  if (!there || there.some(({ name }) => name === DATABASES.notes)) await new DiskStore(DATABASES.notes, LIBRARY_TABLES).destroy();
}

export async function makeSession(): Promise<{ session: Session; own: Store; shared: Store; started: Promise<void> }> {
  if (isSample()) {
    const { sampleGitHub, SAMPLE_ACCOUNT } = await import("../fake/sample");
    const hub = sampleGitHub(new Date());
    const own = new MemoryStore();
    const session = new Session({ own, pictures: new MemoryStore(), engine: () => worker("sample"), github: (token) => new GitHub({ token, fetch: hub.fetch }), sample: true });
    return { session, own, shared: new MemoryStore(), started: session.signIn(SAMPLE_ACCOUNT) };
  }
  const own = new DiskStore(DATABASES.own, OWN_TABLES);
  const shared = new DiskStore(DATABASES.shared, SHARED_TABLES);
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
  const session = new Session({
    own,
    shared,
    pictures: new DiskStore(DATABASES.notes, LIBRARY_TABLES),
    engine: () => worker("notes"),
    sweep,
    github: connectTo,
    tell: (news) => channel?.postMessage(news),
  });
  channel?.addEventListener("message", ({ data }: MessageEvent<News>) => {
    // Signed out in another tab: this one lets go of everything as well.
    if (data === "out") start();
    else void session.hear(data).catch(() => undefined);
  });
  return { session, own, shared, started: session.start() };
}
