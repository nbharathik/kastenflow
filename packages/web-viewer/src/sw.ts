// The service worker. It keeps the page's own files, so that the page opens
// at once and without a connection, and it takes what other apps share. It
// never sees GitHub, a note or the token: requests to any other place, or
// outside this folder, are none of its business.

import { keepShared } from "./app/shared";
import { DiskStore } from "./store/idb";
import { CACHE, DATABASES } from "./store/names";

interface Kept extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface Asked extends Kept {
  request: Request;
  respondWith(answer: Promise<Response>): void;
}
declare const self: {
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install" | "activate", heard: (event: Kept) => void): void;
  addEventListener(type: "fetch", heard: (event: Asked) => void): void;
  addEventListener(type: "message", heard: (event: MessageEvent) => void): void;
};

/** Filled in when the page is built: its version, the files it opens with, those that may come later, and those kept once they were asked for. */
declare const __PAGE__: { version: string; first: string[]; later: string[]; asked: string[] };
const { version, first, later, asked } = __PAGE__;
const cacheName = CACHE + version;
const scope = new URL(self.registration.scope);
const at = (file: string) => new URL(file, scope).href;
const known = new Set([...first, ...later].map(at));
const keptOnceAsked = new Set(asked.map(at));

self.addEventListener("install", (event) => {
  // All of these, or this version is not taken. "reload" passes by the browser's own cache, so no old file slips in.
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(first.map((file) => new Request(at(file), { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(CACHE) && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
      // The maths code and its fonts, for the first formula that is met without a connection.
      const cache = await caches.open(cacheName);
      await Promise.all(later.map((file) => cache.add(at(file)).catch(() => undefined)));
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "take over") void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (request.method === "POST" && url.pathname === `${scope.pathname}share`) return event.respondWith(share(request));
  if (request.method !== "GET") return;
  const page = request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`);
  const file = page ? at("./") : url.origin + url.pathname;
  if (keptOnceAsked.has(file)) return event.respondWith(kept(file, request));
  if (!page && !known.has(file)) return;
  event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(file)) ?? fetch(request)));
});

/** What draws slides: from here once it was fetched, so that a deck can be shown again without a connection. */
async function kept(file: string, request: Request): Promise<Response> {
  const cache = await caches.open(cacheName);
  const have = await cache.match(file);
  if (have) return have;
  const answer = await fetch(request);
  if (answer.ok) await cache.put(file, answer.clone()).catch(() => undefined);
  return answer;
}

/** Something shared from another app waits in a small store of its own until the person adds or discards it. Its words never go into an address. */
async function share(request: Request): Promise<Response> {
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? "").slice(0, 100_000);
  const store = new DiskStore(DATABASES.shared, ["shared"]);
  await keepShared(store, { title: text("title"), text: text("text"), url: text("url") });
  return Response.redirect(at("./?shared"), 303);
}
