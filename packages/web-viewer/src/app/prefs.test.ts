import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryStore } from "../store/store";
import { Prefs } from "./prefs";

/** The browser's locks as far as a tab needs them. A closed tab lets go of its own. */
class Browser {
  private readonly held = new Map<string, number>();
  readonly disk = new Map<string, Map<string, unknown>>();
  private tabs = 0;

  async open() {
    const tab = ++this.tabs;
    const request = async (name: string, given: unknown, work?: (lock: unknown) => unknown) => {
      const run = (work ?? given) as (lock: unknown) => unknown;
      if (this.held.has(name)) return run(null);
      this.held.set(name, tab);
      try {
        return await run({ name });
      } finally {
        this.held.delete(name);
      }
    };
    const prefs = new Prefs(new MemoryStore(this.disk), () => undefined, { request } as never);
    await prefs.start();
    const close = async () => {
      await prefs.flush();
      for (const [name, owner] of this.held) if (owner === tab) this.held.delete(name);
    };
    return { prefs, close, type: (text: string, journal = false) => prefs.setDraft({ text, journal }) };
  }
}

let browser: Browser;
beforeEach(() => void (browser = new Browser()));
const texts = () => [...(browser.disk.get("drafts")?.values() ?? [])].map((draft) => (draft as { text: string }).text);

describe("what is typed and not saved", () => {
  it("is there after the page was closed, and gone once it was saved", async () => {
    const first = await browser.open();
    first.type("Half a thought", true);
    await first.close();
    const second = await browser.open();
    expect(second.prefs.getDraft()).toEqual({ text: "Half a thought", journal: true });
    second.type("", true);
    await second.close();
    expect((await browser.open()).prefs.getDraft().text).toBe("");
    expect(texts()).toEqual([]);
  });

  it("is not touched by another tab that is hidden or closed", async () => {
    const one = await browser.open();
    const two = await browser.open();
    one.type("Long thought in tab one");
    await one.prefs.flush();
    await two.prefs.flush();
    await two.close();
    await one.close();
    expect((await browser.open()).prefs.getDraft().text).toBe("Long thought in tab one");
  });

  it("stays apart in two tabs, and nothing of either is lost when both are closed", async () => {
    const one = await browser.open();
    one.type("One");
    await one.prefs.flush();
    const two = await browser.open();
    expect(two.prefs.getDraft().text).toBe("");
    two.type("Two");
    expect(await two.prefs.anyTyped()).toBe(true);
    await one.close();
    await two.close();
    expect((await browser.open()).prefs.getDraft().text.split("\n\n").sort()).toEqual(["One", "Two"]);
    expect(texts()).toHaveLength(1);
  });

  it("comes a moment later when the page before still held it, but not into what is being typed", async () => {
    vi.useFakeTimers();
    try {
      const before = await browser.open();
      before.type("Kept");
      await before.prefs.flush();
      const typing = await browser.open();
      const waiting = await browser.open();
      const told = vi.fn();
      waiting.prefs.subscribe(told);
      typing.type("New");
      await before.close();
      await vi.advanceTimersByTimeAsync(1000);
      expect(typing.prefs.getDraft().text).toBe("New");
      expect(waiting.prefs.getDraft().text).toBe("Kept");
      expect(told).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when it could not be kept", async () => {
    const { prefs, type } = await browser.open();
    type("Full disk");
    vi.spyOn(MemoryStore.prototype, "write").mockRejectedValueOnce(new Error("full"));
    expect(await prefs.flush()).toBe(false);
    expect(await prefs.flush()).toBe(true);
    expect(texts()).toEqual(["Full disk"]);
  });
});
