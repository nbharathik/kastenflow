import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiskStore } from "./idb";

/** As much of the browser's database as taking one away needs. `held` is another page that does not let go of it. */
function fakeDatabase(held: "" | "for a moment" | "for good" | "from the start") {
  const rows = new Map([["texts", new Map<string, unknown>([["a.md", "words"]])]]);
  const said: string[] = [];
  const later = (work: () => void) => void setTimeout(work);
  const request = (work: (it: Record<string, (() => void) | undefined>) => void) => {
    const it: Record<string, (() => void) | undefined> = {};
    later(() => work(it));
    return it;
  };
  const database = {
    objectStoreNames: { contains: () => true },
    close: () => said.push("closed"),
    transaction: () => {
      const it: Record<string, unknown> = { objectStore: (name: string) => ({ clear: () => rows.get(name)?.clear() }) };
      later(() => (said.push("cleared"), (it.oncomplete as () => void)()));
      return it;
    },
  };
  return {
    rows,
    said,
    open: () => (held === "from the start" ? request(() => undefined) : request((it) => (Object.assign(it, { result: database }), it.onsuccess?.()))),
    deleteDatabase: () =>
      request((it) => {
        said.push("asked to delete");
        if (held === "" ) return it.onsuccess?.();
        it.onblocked?.();
        if (held === "for a moment") setTimeout(() => it.onsuccess?.(), 1000);
      }),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("taking a store off the device", () => {
  const destroy = async (held: Parameters<typeof fakeDatabase>[0]) => {
    const fake = fakeDatabase(held);
    vi.stubGlobal("indexedDB", fake);
    const end = new DiskStore("notes", ["texts"]).destroy().then(
      () => "gone",
      (error: Error) => error.name,
    );
    let ended = "";
    void end.then((how) => (ended = how));
    await vi.advanceTimersByTimeAsync(30_000);
    return { ended, ...fake };
  };

  it("empties it first, then deletes it", async () => {
    const { ended, said, rows } = await destroy("");
    expect([ended, said, rows.get("texts")!.size]).toEqual(["gone", ["cleared", "closed", "asked to delete"], 0]);
  });

  it("waits a moment for another page that is letting go of it", async () => {
    expect((await destroy("for a moment")).ended).toBe("gone");
  });

  it("says so when another page keeps it, with its rows gone all the same", async () => {
    const { ended, rows } = await destroy("for good");
    expect([ended, rows.get("texts")!.size]).toEqual(["HeldError", 0]);
  });

  it("says so when it cannot even be opened, and asks for it to be deleted", async () => {
    const { ended, said } = await destroy("from the start");
    expect([ended, said]).toEqual(["HeldError", ["asked to delete"]]);
  });
});
