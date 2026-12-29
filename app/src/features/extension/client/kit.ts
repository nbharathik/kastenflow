// Stand-ins for the browser and for Kasten, for testing the browser extension's
// own code (`browser-extension/src`): its storage, a Kasten that answers its
// routes, and the page a tab shows.

import { createHash, createHmac } from "node:crypto";

import type { BackgroundEnv, Mark } from "../../../../../browser-extension/src/background";
import type { Fetch, PageRead, StorageArea, Tab } from "../../../../../browser-extension/src/env";
import type { Saved, Targets } from "../../../../../browser-extension/src/model";

export interface Memory extends StorageArea {
  data: Record<string, unknown>;
}

/** `chrome.storage.local`, in memory. */
export function memory(initial: Record<string, unknown> = {}): Memory {
  const data = { ...initial };
  return {
    data,
    get: (keys) => Promise.resolve(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))),
    all: () => Promise.resolve({ ...data }),
    set: (items) => {
      Object.assign(data, items);
      return Promise.resolve();
    },
    remove: (keys) => {
      for (const key of keys) delete data[key];
      return Promise.resolve();
    },
  };
}

/** The token the stand-in for Kasten gives, and knows. */
export const TOKEN = "tok-43-characters-long-0123456789abcdefghi";

/** What a Kasten that was paired with `TOKEN` answers a hello with. */
export const proofOf = (host: string, nonce: string): string => createHmac("sha256", createHash("sha256").update(TOKEN).digest("hex")).update(`kastenflow-hello-1 ${host} ${nonce}`).digest("hex");

/** What Kasten was asked. */
export interface Call {
  url: string;
  path: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** What Kasten answers: a status and a JSON body, or nothing at all (it is closed). */
export type Answer = { status?: number; body?: unknown } | "closed";

export const PLACES: Targets = {
  vault: "Notes",
  inbox: { name: "Captures" },
  projects: [
    { id: "trip", name: "Trip" },
    { id: "work", name: "Work" },
  ],
  pages: [{ path: "library/reading.md", title: "Reading list" }],
};

/** A Kasten on 127.0.0.1 that answers its routes as it should, unless `answer` says otherwise. A hello it always
 * answers unless it is closed; those are kept apart from the other calls. */
export function kasten(answer: (call: Call) => Answer | undefined = () => undefined) {
  const calls: Call[] = [];
  const hellos: Call[] = [];
  const send: Fetch = (url, init) => {
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
    const call: Call = { url, path: new URL(url).pathname, method: init.method ?? "GET", headers, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined };
    const hello = call.path === "/v1/hello";
    (hello ? hellos : calls).push(call);
    const given = answer(call);
    const said = hello && given !== "closed" ? { body: { proof: proofOf(new URL(url).host, (call.body as { nonce: string }).nonce) } } : (given ?? usual(call));
    if (said === "closed") return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(new Response(JSON.stringify(said.body ?? {}), { status: said.status ?? 200, headers: { "Content-Type": "application/json" } }));
  };
  return { send, calls, hellos };
}

function usual(call: Call): Answer {
  switch (call.path) {
    case "/v1/pair":
      return { body: { token: TOKEN, id: "a1b2c3d4", vault: "Notes" } };
    case "/v1/targets":
      return { body: PLACES };
    case "/v1/pdf":
      return { body: { ok: true, path: "sources/a.pdf", title: (call.body as { title?: string }).title || "a.pdf", place: "Sources", already: false } };
    case "/v1/picture":
    case "/v1/capture": {
      const request = call.body as { title?: string; target?: { kind: string; project?: string } };
      const place = request.target?.kind === "project" ? (request.target.project ?? "") : request.target?.kind === "page" ? "Reading list" : "Captures";
      return { body: { ok: true, path: "inbox/saved.md", title: request.title || "Saved", place } satisfies Saved };
    }
    default:
      return { status: 404, body: { error: "No such route" } };
  }
}

export const TAB: Tab = { id: 7, url: "https://example.com/guide/slip-box", title: "Slip-box basics" };

export const READ: PageRead = {
  title: "Slip-box basics",
  selectionHtml: "<p>One idea per note.</p>",
  selectionText: "One idea per note.",
  html: "<html><body><article><h1>Slip-box</h1><p>Body text.</p></article></body></html>",
  text: "Slip-box\n\nBody text.",
};

/** The browser around the extension's background: its button, menu and clock are lists to look at. */
export function browser(storage: Memory, send: Fetch, page: PageRead | null = READ) {
  const badges: [string, Mark][] = [];
  const timers: { then: () => void; ms: number }[] = [];
  const menus: { id: string; title: string; contexts: readonly string[] }[] = [];
  const cleared: number[] = [];
  /** The tabs a box was asked for in, and the windows a picture was taken of. */
  const asked: number[] = [];
  const shots: (number | undefined)[] = [];
  const env: BackgroundEnv = {
    storage,
    read: () => Promise.resolve(page),
    send,
    badge: (text, mark) => void badges.push([text, mark]),
    addMenu: (item) => void menus.push(item),
    clearMenus: () => {
      cleared.push(menus.length);
      menus.length = 0;
      return Promise.resolve();
    },
    pickArea: (tabId) => Promise.resolve(asked.push(tabId) > 0),
    shoot: (windowId) => Promise.resolve(`shot ${shots.push(windowId)}`),
    crop: (shot, area) => Promise.resolve(btoa(`${shot} ${area.width}x${area.height}`)),
    later: (then, ms) => void timers.push({ then, ms }),
  };
  return { env, badges, timers, menus, cleared, asked, shots };
}

/** What is kept under keys that begin with `start`: the clips that wait (`clip:`), or how clips went (`said:`). */
export const kept = <T>({ data }: Memory, start: "clip:" | "said:"): T[] => Object.keys(data).flatMap((key) => (key.startsWith(start) ? [data[key] as T] : []));
