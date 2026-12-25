// "Picture of an area": the box in the page, the part of the picture it is, and
// what is sent. Nothing is taken before a box was drawn, and what is taken
// waits in the browser like any other clip.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { areaIn, buildPicture, cutOf, dayOf } from "../../../../../browser-extension/src/area";
import { pickArea } from "../../../../../browser-extension/src/area-pick";
import { onArea, onMenuClick, sendNow } from "../../../../../browser-extension/src/background";
import { base64, smaller } from "../../../../../browser-extension/src/crop";
import type { Clip } from "../../../../../browser-extension/src/waiting";
import { TAB, TOKEN, browser, kasten, kept, memory, type Answer, type Call } from "./kit";

const AREA = { x: 10, y: 20, width: 100, height: 50, viewWidth: 1000, viewHeight: 500 };
const tab = { ...TAB, windowId: 3 };

function setup(answer: (call: Call) => Answer | undefined = () => undefined, stored: Record<string, unknown> = {}) {
  const storage = memory({ token: TOKEN, ...stored });
  const fake = kasten(answer);
  return { storage, fake, ...browser(storage, fake.send, null) };
}

describe("the box in the tab's picture", () => {
  it("is found at any zoom and on any screen, and never reaches over the edge", () => {
    expect(cutOf(AREA, 1000, 500)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
    expect(cutOf(AREA, 2500, 1250)).toEqual({ x: 25, y: 50, width: 250, height: 125 });
    expect(cutOf({ ...AREA, x: 950, y: -5, width: 100, height: 600 }, 1000, 500)).toEqual({ x: 950, y: 0, width: 50, height: 500 });
  });

  it("comes only in a message that is whole", () => {
    expect(areaIn({ kind: "kasten-area", ...AREA })).toEqual(AREA);
    for (const odd of [null, "send-now", AREA, { kind: "kasten-area" }, { kind: "kasten-area", ...AREA, width: 0 }, { kind: "kasten-area", ...AREA, x: "1" }]) expect(areaIn(odd)).toBeNull();
  });

  it("is written as text whole, and shrinks when it takes too much room", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
    expect(Uint8Array.from(atob(base64(bytes)), (c) => c.charCodeAt(0))).toEqual(bytes);
    expect(smaller(400, 100)).toBeCloseTo(0.475);
    expect(smaller(101, 100)).toBe(0.9);
  });
});

describe("a picture that was drawn", () => {
  it("goes to Kasten with the page's address, title and day", async () => {
    const { env, fake, badges, shots } = setup();
    await onArea(env, AREA, tab);
    expect(shots).toEqual([3]);
    const call = fake.calls.at(-1)!;
    expect(call.path).toBe("/v1/picture");
    expect(call.body).toEqual({ url: TAB.url, title: TAB.title, target: { kind: "inbox" }, png: btoa("shot 1 100x50"), day: dayOf(new Date()) });
    expect(badges.at(-1)).toEqual(["✓", "good"]);
  });

  it("waits in the browser while Kasten is closed", async () => {
    let closed = true;
    const { env, storage, fake } = setup(() => (closed ? "closed" : undefined));
    await onArea(env, AREA, tab);
    expect(kept<Clip>(storage, "clip:")).toMatchObject([{ part: true, request: { png: btoa("shot 1 100x50") } }]);
    closed = false;
    await sendNow(env);
    expect(kept<Clip>(storage, "clip:")).toEqual([]);
    expect(fake.calls.at(-1)!.path).toBe("/v1/picture");
  });

  it("is a card: not a quote in a page, and only of a web page", () => {
    expect(buildPicture("AA", tab, { kind: "page", path: "a.md" }).request.target).toEqual({ kind: "inbox" });
    expect(buildPicture("AA", tab, { kind: "project", project: "trip" }).request.target).toEqual({ kind: "project", project: "trip" });
    expect(() => buildPicture("AA", { url: "chrome://settings" }, { kind: "inbox" })).toThrow("web pages");
  });

  it("says so when the browser took none, or Kasten is too old for one", async () => {
    const none = setup();
    none.env.shoot = () => Promise.reject(new Error("The tab is gone"));
    await onArea(none.env, AREA, tab);
    expect(none.badges.at(-1)).toEqual(["!", "bad"]);
    const old = setup(() => ({ status: 404, body: { error: "No such route" } }));
    await onArea(old.env, AREA, tab);
    expect(kept<Clip>(old.storage, "clip:")).toMatchObject([{ held: "refused", why: expect.stringContaining("too old") }]);
  });

  it("is asked for from the menu, which takes nothing by itself", async () => {
    const { env, asked, shots, fake } = setup();
    await onMenuClick(env, { menuItemId: "kasten-area" }, tab);
    expect([asked, shots, fake.calls]).toEqual([[TAB.id], [], []]);
  });
});

describe("the overlay in the page", () => {
  const cover = () => document.getElementById("kasten-area-overlay");
  const point = (type: string, clientX: number, clientY: number) => cover()!.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }), { pointerId: 1 }));
  const sendMessage = vi.fn(() => Promise.resolve());
  beforeEach(() => void vi.stubGlobal("chrome", { runtime: { sendMessage } }));
  afterEach(() => {
    cover()?.remove();
    sendMessage.mockClear();
    vi.unstubAllGlobals();
  });

  it("says where the box is once it is drawn, from any corner, and is gone by then", async () => {
    pickArea();
    pickArea();
    expect(document.querySelectorAll("#kasten-area-overlay")).toHaveLength(1);
    point("pointerdown", 110, 70);
    point("pointermove", 50, 40);
    point("pointerup", 10, 20);
    expect(cover()).toBeNull();
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({ kind: "kasten-area", x: 10, y: 20, width: 100, height: 50, viewWidth: innerWidth, viewHeight: innerHeight }));
  });

  it("takes a click for no box, and Escape for the end", async () => {
    pickArea();
    point("pointerdown", 10, 10);
    point("pointerup", 12, 11);
    expect(cover()).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(cover()).toBeNull();
    await new Promise((done) => setTimeout(done, 100));
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
