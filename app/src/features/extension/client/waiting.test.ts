// Clips that cannot be sent at once wait in the browser: a Kasten that is
// closed, a browser that stops the extension half-way, a project that is gone,
// an answer that makes no sense. None is lost, none is kept twice.

import { afterEach, describe, expect, it, vi } from "vitest";

import { onMenuClick, sendNow } from "../../../../../browser-extension/src/background";
import { FULL, MOST_CLIPS, type Clip, type Result } from "../../../../../browser-extension/src/waiting";
import { TAB, browser, kasten, kept, memory, type Answer, type Call, type Memory } from "./kit";

const TOKEN = "tok-43-characters-long-0123456789abcdefghi";
const words = (text: string) => ({ menuItemId: "kasten-selection", pageUrl: TAB.url, selectionText: text });
/** A page of its own for each clip. */
const tab = (n: number | string) => ({ url: `https://example.com/${n}`, title: `Page ${n}` });
const clips = (storage: Memory) => kept<Clip>(storage, "clip:");
const said = (storage: Memory) => kept<Result>(storage, "said:").map(({ text }) => text);

function setup(answer: (call: Call) => Answer | undefined = () => undefined, stored: Record<string, unknown> = {}) {
  const storage = memory({ token: TOKEN, ...stored });
  const fake = kasten(answer);
  return { storage, fake, ...browser(storage, fake.send, null) };
}
afterEach(() => vi.resetModules());

describe("clips made while Kasten is closed", () => {
  it("wait, and all go in their order at the next one, each told by itself", async () => {
    let closed = true;
    const { env, storage, fake, badges } = setup(() => (closed ? "closed" : undefined));
    await onMenuClick(env, words("One"), tab(1));
    await onMenuClick(env, words("Two"), tab(2));
    expect(clips(storage).map((clip) => clip.request.text)).toEqual(["One", "Two"]);
    expect(badges.at(-1)).toEqual(["2", "waits"]);
    // Nobody is there for the first, so the second is not tried as well.
    expect(fake.calls).toHaveLength(2);
    closed = false;
    fake.calls.length = 0;
    await onMenuClick(env, words("Three"), tab(3));
    expect(fake.calls.map((call) => (call.body as { text: string }).text)).toEqual(["One", "Two", "Three"]);
    expect(clips(storage)).toEqual([]);
    expect(said(storage)).toEqual(["Sent to Captures: Page 1", "Sent to Captures: Page 2", "Sent to Captures: Page 3"]);
  });

  it("go in the order they were made, also within one millisecond and after the clock was set back", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(5000);
    try {
      let closed = true;
      const { env, fake } = setup(() => (closed ? "closed" : undefined));
      const made = ["One", "Two", "Three", "Four", "Five"];
      for (const [n, text] of made.entries()) {
        if (n === 3) clock.mockReturnValue(1000);
        await onMenuClick(env, words(text), tab(n));
      }
      closed = false;
      fake.calls.length = 0;
      await sendNow(env);
      expect(fake.calls.map((call) => (call.body as { text: string }).text)).toEqual(made);
    } finally {
      clock.mockRestore();
    }
  });

  it("go when the browser starts", async () => {
    let closed = true;
    const { env, storage, badges } = setup(() => (closed ? "closed" : undefined));
    await onMenuClick(env, words("One"), tab(1));
    closed = false;
    await sendNow(env);
    expect(clips(storage)).toEqual([]);
    expect(badges.at(-1)).toEqual(["", "waits"]);
  });

  it("are as many as the browser has room for, and one more is not taken without a word", async () => {
    let closed = true;
    const { env, storage, badges, fake } = setup(() => (closed ? "closed" : undefined));
    for (let i = 0; i < MOST_CLIPS; i++) await onMenuClick(env, words(`Words ${i}`), tab(i));
    await onMenuClick(env, words("One too many"), tab("more"));
    expect(clips(storage)).toHaveLength(MOST_CLIPS);
    expect(said(storage)).toEqual([`“Page more” was not kept. ${FULL}`]);
    expect(badges.at(-1)).toEqual(["!", "bad"]);
    // With Kasten open a full browser is no matter.
    closed = false;
    fake.calls.length = 0;
    await onMenuClick(env, words("One more"), tab("open"));
    expect(fake.calls).toHaveLength(1);
    expect(said(storage).at(-1)).toBe("Sent to Captures: Page open");
  });

  it("are not taken when the browser refuses to keep them, which is said", async () => {
    const { env, storage } = setup(() => "closed");
    const set = storage.set;
    storage.set = (items) => (Object.keys(items)[0]!.startsWith("clip:") ? Promise.reject(new Error("QUOTA_BYTES quota exceeded")) : set(items));
    await onMenuClick(env, words("One"), tab(1));
    expect(said(storage)).toEqual([`“Page 1” was not kept. ${FULL}`]);
  });
});

describe("a clip that was on its way", () => {
  it("is still there when the browser stopped the extension half-way, and goes with the same id", async () => {
    // Each worker is a fresh one, as the browser starts it.
    const first = await import("../../../../../browser-extension/src/background");
    const storage = memory({ token: TOKEN });
    void first.onMenuClick(browser(storage, () => new Promise(() => {}), null).env, words("One"), tab(1));
    await vi.waitFor(() => expect(clips(storage)).toHaveLength(1));
    const { id } = clips(storage)[0]!;
    vi.resetModules();
    const next = await import("../../../../../browser-extension/src/background");
    const fake = kasten();
    await next.sendNow(browser(storage, fake.send, null).env);
    expect(fake.calls.map((call) => call.headers["X-Kasten-Clip"])).toEqual([id]);
    expect(clips(storage)).toEqual([]);
  });

  it("goes once when the menu and the popup send at the same time", async () => {
    const { env, storage, fake } = setup();
    await Promise.all([onMenuClick(env, words("One"), tab(1)), sendNow(env), onMenuClick(env, words("Two"), tab(2)), sendNow(env)]);
    expect(fake.calls).toHaveLength(2);
    expect(said(storage).sort()).toEqual(["Sent to Captures: Page 1", "Sent to Captures: Page 2"]);
  });

  it("goes to the inbox when its project is gone, and says so", async () => {
    const { env, storage, fake } = setup((call) => ((call.body as { target?: { kind: string } }).target?.kind === "project" ? { status: 422, body: { error: "No project called trip" } } : undefined), { lastTarget: { kind: "project", project: "trip" } });
    await onMenuClick(env, words("One"), tab(1));
    expect(fake.calls).toHaveLength(2);
    expect(said(storage)).toEqual(["Sent to Captures: Page 1. No project called trip, so it went to your Inbox."]);
  });

  it("stays when its page is saved already but its note is not", async () => {
    const page = (id: string, note?: string) => ({ id, at: 1, note: "", part: false, request: { url: TAB.url!, title: id, text: "Body", ...(note ? { note, noted: "2026-12-25T10:00" } : {}) } }) satisfies Clip;
    const saved = { status: 409, body: { error: "Already saved", existing: [{ path: "inbox/a.md", title: "A", captured: null }] } };
    // One without a note is as an earlier version kept it.
    const { env, storage } = setup(() => saved, { "clip:a": page("a"), "clip:b": page("b", "Why I keep it") });
    await sendNow(env);
    expect(clips(storage)).toMatchObject([{ id: "b", held: "saved", request: { note: "Why I keep it" } }]);
  });

  it("waits when the answer is not Kasten's, whatever it looks like", async () => {
    for (const answer of [{ body: {} }, { body: { ok: true } }, { body: [1] }, { status: 404, body: { message: "Not found" } }, { status: 500, body: { error: "The disk is full" } }] satisfies Answer[]) {
      const { env, storage } = setup(() => answer);
      await onMenuClick(env, words("One"), tab(1));
      expect(clips(storage), JSON.stringify(answer)).toMatchObject([{ request: { text: "One" }, why: expect.stringMatching(/^That did not look like|^KastenFlow refused that \(404\)|^The disk is full/) }]);
      expect(clips(storage)[0]!.held).toBeUndefined();
    }
  });

  it("does not trip over something else that is kept under its key", async () => {
    const { env, storage, fake } = setup(undefined, { "clip:x": { id: 3 }, "clip:y": "words", "said:z": null });
    await onMenuClick(env, words("One"), tab(1));
    expect(fake.calls).toHaveLength(1);
    expect(storage.data["clip:y"]).toBe("words");
  });
});
