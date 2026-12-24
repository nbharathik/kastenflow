// The worker that keeps and reads the notes. A page's rules about where it may
// connect do not reach into a worker, so this one gives up the network before
// it sees a single note.

import { DiskStore } from "../store/idb";
import { DATABASES } from "../store/names";
import { MemoryStore } from "../store/store";
import { Library } from "./library";
import { LIBRARY_TABLES } from "./library-tables";
import { serve } from "./protocol";

const scope = self as unknown as Record<string, unknown>;
for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "EventSource", "WebTransport", "importScripts", "Worker", "BroadcastChannel"]) {
  if (name in scope) Object.defineProperty(scope, name, { value: undefined, configurable: false, writable: false });
}

// The sample notes stay in memory: the page names the worker so.
serve(self as unknown as Worker, new Library(self.name === "sample" ? new MemoryStore() : new DiskStore(DATABASES.notes, LIBRARY_TABLES)));
