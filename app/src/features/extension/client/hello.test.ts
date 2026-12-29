// Before anything goes out, KastenFlow shows that it knows the pairing. Whatever
// else may listen on the port hears one random number, and every clip is kept.

import { fireEvent, waitFor, within } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { onMenuClick, sendNow } from "../../../../../browser-extension/src/background";
import { Kasten, KastenError } from "../../../../../browser-extension/src/client";
import { sendWaiting } from "../../../../../browser-extension/src/deliver";
import type { Fetch } from "../../../../../browser-extension/src/env";
import { provesPairing } from "../../../../../browser-extension/src/hello";
import { startPopup } from "../../../../../browser-extension/src/popup";
import type { Clip } from "../../../../../browser-extension/src/waiting";
import { READ, TAB, TOKEN, browser, kasten, kept, memory, proofOf } from "./kit";

const clip = (id: string, at: number, more: Partial<Clip> = {}): Clip => ({ id, at, note: "", part: false, request: { url: `https://example.com/${id}`, title: id, text: `The words of ${id}` }, ...more });
const two = () => memory({ token: TOKEN, vault: "Notes", "clip:a": clip("a", 1), "clip:b": clip("b", 2) });
const waiting = (storage: ReturnType<typeof two>) => kept<Clip>(storage, "clip:");

/** Something on the port that gives every request the same answer, or what `body` makes of it. */
function always(status: number, body: unknown) {
  const heard: { path: string; init: RequestInit }[] = [];
  const send: Fetch = (url, init) => {
    heard.push({ path: new URL(url).pathname, init });
    const said: unknown = typeof body === "function" ? (body as (init: RequestInit) => unknown)(init) : body;
    return Promise.resolve(new Response(JSON.stringify(said), { status }));
  };
  return { send, heard };
}
/** What `fetch` throws when its time is up. */
const timedOut = () => Object.assign(new Error("signal timed out"), { name: "TimeoutError" });
const nonceIn = (init: RequestInit) => (JSON.parse(String(init.body)) as { nonce: string }).nonce;

/** Every request was a hello with a number of its own and nothing else. */
function onlyHellos(heard: { path: string; init: RequestInit }[]) {
  expect(heard.length).toBeGreaterThan(0);
  for (const { path, init } of heard) {
    expect(path).toBe("/v1/hello");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(Object.keys(JSON.parse(String(init.body)) as object)).toEqual(["nonce"]);
    expect(nonceIn(init)).toMatch(/^[0-9a-f]{64}$/);
  }
  expect(new Set(heard.map(({ init }) => nonceIn(init))).size).toBe(heard.length);
}

const OK = { ok: true, path: "a.md", title: "Kept", place: "Captures" };
const NOT_KASTEN: [string, number, unknown][] = [
  ["says ok to everything", 200, OK],
  ["makes a proof up", 200, { ...OK, proof: "00".repeat(32) }],
  ["gives the number back", 200, (init: RequestInit) => ({ ...OK, proof: nonceIn(init) })],
  ["has the proof for another port", 200, (init: RequestInit) => ({ ...OK, proof: proofOf("127.0.0.1:7500", nonceIn(init)) })],
  ["refuses everything", 422, { error: "This cannot be kept" }],
  ["does not know the pairing", 401, { error: "This extension is not paired" }],
  ["is a KastenFlow from before the hello", 404, { error: "KastenFlow's extension routes are /v1/pair, /v1/targets, /v1/capture, /v1/picture and /v1/pdf" }],
  ["has had too many requests", 429, { error: "Too many requests" }],
];

describe("a listener that does not show it knows the pairing", () => {
  it.each(NOT_KASTEN)("%s: it is sent no token and no clip, and everything still waits", async (_name, status, body) => {
    const other = always(status, body);
    const storage = two();
    const before = { ...storage.data };
    const out = await sendWaiting({ storage, send: other.send });
    onlyHellos(other.heard);
    // The second is not tried: nobody is there to take it.
    expect(other.heard).toHaveLength(1);
    expect(storage.data).toEqual(before);
    expect(Object.values(out).map(({ kind }) => kind)).toEqual(["waits", "waits"]);
  });

  it("is sent nothing by a click either, and the clip of the click waits", async () => {
    const other = always(200, OK);
    const storage = memory({ token: TOKEN });
    const { env, badges } = browser(storage, other.send);
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
    onlyHellos(other.heard);
    expect(waiting(storage)).toMatchObject([{ request: { url: TAB.url } }]);
    expect(badges.at(-1)).toEqual(["1", "waits"]);
  });

  it("is not asked for the places, a PDF, a picture or a paper", async () => {
    const other = always(200, OK);
    const client = new Kasten(7434, TOKEN, other.send);
    const url = "https://example.com/a";
    for (const ask of [() => client.targets(), () => client.capture({ url, pdf: true }), () => client.capture({ url, png: "AAAA" }), () => client.capture({ url, paper: { meta: [], ld: [] } })]) {
      await expect(ask()).rejects.toMatchObject({ trouble: "closed", message: expect.stringContaining("nothing was sent") as string });
    }
    onlyHellos(other.heard);
  });
});

describe("the proof", () => {
  it("is the one KastenFlow works out", async () => {
    const nonce = "00112233445566778899aabbccddeeff".repeat(2);
    const proof = "a6561538e0062a435e866628d64aa342b05d1a09b276bb5bcf7062e2274180a2";
    expect(await provesPairing(proof, TOKEN, 7434, nonce)).toBe(true);
    expect(await provesPairing(proof, TOKEN, 7435, nonce)).toBe(false);
    expect(await provesPairing(proof, `${TOKEN}x`, 7434, nonce)).toBe(false);
    for (const bad of [undefined, null, "", proof.toUpperCase(), proof.slice(2), [proof]]) expect(await provesPairing(bad, TOKEN, 7434, nonce)).toBe(false);
  });

  it("is asked for before every request with the token, and not before pairing", async () => {
    const fake = kasten();
    await new Kasten(7434, null, fake.send).pair("ABCD2345", "Edge");
    expect(fake.hellos).toEqual([]);
    await sendWaiting({ storage: two(), send: fake.send });
    expect([fake.hellos.length, fake.calls.length]).toEqual([2, 3]);
  });
});

describe("the popup", () => {
  const root = document.createElement("main");
  afterEach(() => root.remove());
  const open = async (send: Fetch) => {
    document.body.append(root);
    const storage = memory({ token: TOKEN, vault: "Notes" });
    await startPopup({ storage, activeTab: () => Promise.resolve(TAB), read: () => Promise.resolve(READ), pickArea: () => Promise.resolve(true), send, sendWaiting: () => sendNow(browser(storage, send).env), clearBadge: vi.fn(), close: vi.fn(), browser: "Edge" }, root);
    return storage;
  };

  it("says to update a KastenFlow from before the hello, and keeps what is sent", async () => {
    const other = always(404, { error: "KastenFlow's extension routes are /v1/pair and /v1/targets" });
    const storage = await open(other.send);
    expect(within(root).getByRole("alert").textContent).toMatch(/^Update KastenFlow: .*waits in this browser until then\.$/);
    fireEvent.click(within(root).getByRole("button", { name: "Keep for KastenFlow" }));
    await waitFor(() => expect(waiting(storage)).toHaveLength(1));
    onlyHellos(other.heard);
  });

  it("keeps the pairing when it is said to be unknown, and says how to pair again", async () => {
    const storage = await open(always(401, { error: "Pair with me" }).send);
    expect(within(root).getByRole("alert").textContent).toContain("press “Unpair this browser”, then pair it again");
    expect(root.textContent).not.toContain("Pair with me");
    expect(storage.data["token"]).toBe(TOKEN);
    fireEvent.click(within(root).getByRole("button", { name: "Unpair this browser" }));
    await waitFor(() => expect(within(root).getByLabelText("Pairing code")).toBeTruthy());
  });
});

describe("a clip that KastenFlow cannot keep", () => {
  const words = (call: { body: unknown }) => (call.body as { title?: string }).title;

  it("stays with the reason and lets those behind it go", async () => {
    const fake = kasten((call) => (words(call) === "a" ? { status: 422, body: { error: "There is nothing to keep" } } : undefined));
    const storage = two();
    await sendWaiting({ storage, send: fake.send });
    expect(waiting(storage)).toMatchObject([{ id: "a", held: "refused", why: "There is nothing to keep" }]);
  });

  it("does not hold the others up while it is still being kept", async () => {
    const fake = kasten((call) => (words(call) === "a" ? { status: 429, body: { error: "KastenFlow is still keeping that", keeping: true } } : undefined));
    const storage = two();
    await sendWaiting({ storage, send: fake.send });
    await sendWaiting({ storage, send: fake.send });
    expect(waiting(storage).map(({ id, held }) => [id, held])).toEqual([["a", undefined]]);
  });

  it("is set aside when it takes too long twice, and goes again when the person says", async () => {
    let slow = true;
    const fake = kasten();
    const send: Fetch = (url, init) => (slow && String(init.body).includes("words of a") ? Promise.reject(timedOut()) : fake.send(url, init));
    const storage = two();
    await sendWaiting({ storage, send });
    expect(waiting(storage)).toMatchObject([{ id: "a", slow: true }]);
    expect(waiting(storage)[0]!.held).toBeUndefined();
    await sendWaiting({ storage, send });
    expect(waiting(storage)).toMatchObject([{ id: "a", held: "refused", why: "KastenFlow took more than 20 seconds to answer. It is not tried again by itself." }]);
    expect(await sendWaiting({ storage, send })).toEqual({});
    slow = false;
    const { newsOf } = await import("../../../../../browser-extension/src/popup-waiting");
    const news = newsOf({ storage, sendWaiting: () => sendWaiting({ storage, send }) } as unknown as Parameters<typeof newsOf>[0]);
    await news.refresh();
    fireEvent.click(within(news.element).getByRole("button", { name: "Try again: a" }));
    await waitFor(() => expect(waiting(storage)).toEqual([]));
  });

  it("is a KastenFlow that is closed when the hello itself takes too long", async () => {
    const error = await new Kasten(7434, TOKEN, () => Promise.reject(timedOut())).targets().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KastenError);
    expect(error).toMatchObject({ trouble: "closed", message: "KastenFlow took more than 20 seconds to answer." });
  });
});
