// The right-click menu: a click sends what was clicked to where the last capture
// went, and says how it went on the toolbar button and, once, in the popup.

import { describe, expect, it, vi } from "vitest";

import { makeMenus, onMenuClick } from "../../../../../browser-extension/src/background";
import type { PageRead } from "../../../../../browser-extension/src/env";
import type { Clip, Result } from "../../../../../browser-extension/src/waiting";
import { READ, TAB, browser, kasten, kept, memory, type Answer, type Call, type Memory } from "./kit";

const TOKEN = "tok-43-characters-long-0123456789abcdefghi";

function setup(stored: Record<string, unknown> = { token: TOKEN }, answer?: (call: Call) => Answer | undefined, page: PageRead | null = READ) {
  const storage = memory(stored);
  const fake = kasten(answer);
  return { storage, fake, ...browser(storage, fake.send, page) };
}

const selection = { menuItemId: "kasten-selection", pageUrl: TAB.url, selectionText: "One idea per note." };
const lastResult = (storage: Memory) => kept<Result>(storage, "said:").at(-1)!;
/** The clip that waits. */
const waiting = (storage: Memory) => kept<Clip>(storage, "clip:")[0]!;

describe("the menu", () => {
  it("is made afresh each time: the old one cleared, then page, selection, link, picture and an area", async () => {
    const { env, menus, cleared } = setup();
    await makeMenus(env);
    await makeMenus(env);
    expect(cleared).toEqual([0, 5]);
    expect(menus.map((m) => m.id).sort()).toEqual(["kasten-area", "kasten-image", "kasten-link", "kasten-page", "kasten-selection"]);
  });
});

describe("a click on the menu", () => {
  it("sends the selection to where the last capture went, and ticks the button, then clears it", async () => {
    const { env, fake, storage, badges, timers } = setup({ token: TOKEN, lastTarget: { kind: "project", project: "trip" } });
    await onMenuClick(env, selection, TAB);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ path: "/v1/capture", body: { url: TAB.url, title: "Slip-box basics", html: "<p>One idea per note.</p>", target: { kind: "project", project: "trip" } } });
    expect(fake.calls[0]!.headers["Authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(badges).toEqual([["✓", "good"]]);
    expect(timers.map((t) => t.ms)).toEqual([4000]);
    timers[0]!.then();
    await vi.waitFor(() => expect(badges.at(-1)).toEqual(["", "waits"]));
    expect(kept(storage, "clip:")).toEqual([]);
    expect(lastResult(storage)).toMatchObject({ ok: true, text: "Sent to trip: Slip-box basics" });
  });

  it("leaves a mark until the popup is opened, whatever was ticked a moment before", async () => {
    const { env, badges, timers } = setup();
    await onMenuClick(env, selection, TAB);
    await onMenuClick(env, { menuItemId: "kasten-link", linkUrl: "mailto:someone@example.com" }, TAB);
    expect(badges.at(-1)).toEqual(["!", "bad"]);
    for (const { then } of timers) then();
    await Promise.resolve();
    expect(timers).toHaveLength(1);
    expect(badges.at(-1)).toEqual(["!", "bad"]);
  });

  it("goes to the inbox when nothing was chosen before", async () => {
    const { env, fake } = setup();
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
    expect(fake.calls[0]!.body).toMatchObject({ url: TAB.url, html: READ.html, target: { kind: "inbox" } });
  });

  it("waits when this browser is not paired yet, and sends nothing", async () => {
    const { env, fake, badges, storage } = setup({});
    await onMenuClick(env, selection, TAB);
    expect(fake.calls).toEqual([]);
    expect(badges).toEqual([["1", "waits"]]);
    expect(waiting(storage).request).toMatchObject({ url: TAB.url, html: "<p>One idea per note.</p>" });
  });

  it("waits when Kasten does not know the token, which is forgotten", async () => {
    const { env, storage, badges } = setup({ token: TOKEN, vault: "Notes" }, () => ({ status: 401, body: { error: "This extension is not paired, or its pairing was revoked." } }));
    await onMenuClick(env, selection, TAB);
    expect(storage.data["token"]).toBeUndefined();
    expect(storage.data["vault"]).toBeUndefined();
    expect(badges).toEqual([["1", "waits"]]);
    expect(waiting(storage).request.url).toBe(TAB.url);
  });

  it("waits when Kasten is closed, and keeps the pairing", async () => {
    const { env, storage, badges } = setup({ token: TOKEN }, () => "closed");
    await onMenuClick(env, selection, TAB);
    expect(storage.data["token"]).toBe(TOKEN);
    expect(badges).toEqual([["1", "waits"]]);
    expect(waiting(storage)).toMatchObject({ request: { url: TAB.url, title: "Slip-box basics" } });
  });

  it("keeps a capture that Kasten refused, with what it said, for the popup to show", async () => {
    const { env, storage, badges } = setup({ token: TOKEN }, () => ({ status: 422, body: { error: "There is nothing to keep in that selection" } }));
    await onMenuClick(env, selection, TAB);
    expect(badges[0]).toEqual(["!", "bad"]);
    expect(waiting(storage)).toMatchObject({ held: "refused", why: "There is nothing to keep in that selection" });
  });

  it("says a page is saved already, and that the popup can keep another snapshot", async () => {
    const card = { path: "inbox/a.md", title: "Slip-box basics", captured: "2026-09-01" };
    const { env, storage, badges, fake } = setup({ token: TOKEN }, () => ({ status: 409, body: { error: "Already saved on 2026-09-01", existing: [card] } }));
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
    expect(badges[0]).toEqual(["!", "bad"]);
    expect(lastResult(storage).text).toBe("Already saved on 2026-09-01 as “Slip-box basics”. Nothing was sent: open the extension on that page to save another snapshot.");
    expect(waiting(storage)).toBeUndefined();
    // A selection is not in the page's card by itself, so it is kept until the person says.
    await onMenuClick(env, selection, TAB);
    expect(waiting(storage)).toMatchObject({ held: "saved", why: "Already saved on 2026-09-01 as “Slip-box basics”" });
    // The pairing stays, and the request did not ask for a snapshot.
    expect(storage.data["token"]).toBe(TOKEN);
    expect(fake.calls[0]!.body).not.toHaveProperty("again");
  });

  it("sends nothing from a page it may not send, and says so", async () => {
    const { env, fake, storage } = setup();
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: "chrome://extensions" }, { id: 1, url: "chrome://extensions" });
    expect(fake.calls).toEqual([]);
    expect(lastResult(storage).text).toContain("Only web pages");
  });

  it("says when only the link of a page went, as the browser does not let it be read", async () => {
    const { env, storage, fake } = setup(undefined, undefined, null);
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: "https://example.com/a" }, { id: 7, url: "https://example.com/a", title: "A" });
    expect(fake.calls[0]!.body).toEqual({ url: "https://example.com/a", title: "A", target: { kind: "inbox" } });
    expect(lastResult(storage).text).toBe("Sent to Captures: A. Only its link went: the page's text could not be read.");
  });

  it("has Kasten fetch the PDF when the tab shows one", async () => {
    const { env, storage, fake } = setup(undefined, undefined, null);
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: "https://example.com/a.pdf" }, { id: 7, url: "https://example.com/a.pdf", title: "a.pdf" });
    expect([fake.calls[0]!.path, fake.calls[0]!.body]).toEqual(["/v1/pdf", { url: "https://example.com/a.pdf", title: "a.pdf" }]);
    expect(lastResult(storage).text).toBe("Kept in Sources: a.pdf");
  });

  it("does not wait for good for a page that hangs: its link goes", async () => {
    vi.useFakeTimers();
    try {
      const { env, storage, fake } = setup();
      const sent = onMenuClick({ ...env, read: () => new Promise(() => {}) }, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
      await vi.advanceTimersByTimeAsync(10_000);
      await sent;
      expect(fake.calls[0]!.body).toEqual({ url: TAB.url, title: "Slip-box basics", target: { kind: "inbox" } });
      expect(lastResult(storage).text).toContain("Only its link went");
    } finally {
      vi.useRealTimers();
    }
  });

  it("notes a page of which only the plain text went", async () => {
    const { env, storage } = setup({ token: TOKEN }, undefined, { ...READ, html: `<p>${"x ".repeat(1_000_000)}</p>`, text: "Plain words." });
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
    expect(lastResult(storage).text).toBe("Sent to Captures: Slip-box basics. The page was big, so only its plain text went.");
  });

  it("notes a page that was cut to fit", async () => {
    const huge: PageRead = { ...READ, html: `<p>${"x ".repeat(1_500_000)}</p>`, text: "long line\n".repeat(300_000) };
    const { env, storage, fake } = setup({ token: TOKEN }, undefined, huge);
    await onMenuClick(env, { menuItemId: "kasten-page", pageUrl: TAB.url }, TAB);
    expect(fake.calls[0]!.body).toHaveProperty("text");
    expect(fake.calls[0]!.body).not.toHaveProperty("html");
    expect(lastResult(storage).text).toContain("only the start of its text went");
  });
});
