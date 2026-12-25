import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({ on: true }));
vi.mock("@tauri-apps/api/core", async (original) => ({ ...(await original<typeof import("@tauri-apps/api/core")>()), isTauri: () => tauri.on }));

const real = Object.getOwnPropertyDescriptor(window, "localStorage");

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  if (real) Object.defineProperty(window, "localStorage", real);
  else Reflect.deleteProperty(window, "localStorage");
  sessionStorage.clear();
  localStorage.clear();
});

describe("the example", () => {
  it("is asked nothing of the app's own vaults, while the window stays the app's", async () => {
    const usual = await import("./api");
    expect([usual.inTauri(), usual.inWindow()]).toEqual([true, true]);
    vi.resetModules();
    sessionStorage.setItem("kasten.example", "1");
    const there = await import("./api");
    expect([there.inTauri(), there.inWindow()]).toEqual([false, true]);
  });

  it("connects the samples in memory, under a name of its own, and leaves nothing behind", async () => {
    localStorage.setItem("kasten.theme", "dark");
    localStorage.setItem("kasten.window:/home/a/Notes", "{}");
    const own = localStorage;
    sessionStorage.setItem("kasten.example", "1");
    await import("./example-storage");
    expect(localStorage).not.toBe(own);
    expect(Object.keys(localStorage)).toEqual(["kasten.theme"]);

    const { connectVault } = await import("../features/workspace/vault");
    const { client } = await connectVault();
    expect((await client!.getConfig()).name).toBe("Example");
    const made = await client!.create({ kind: "page", title: "Mine", date: "2026-10-01" });
    expect((await client!.list()).some((n) => n.path === made.meta.path)).toBe(true);
    localStorage.setItem("kasten.prefs", "{}");
    expect(Object.keys(own).sort()).toEqual(["kasten.theme", "kasten.window:/home/a/Notes"]);
  });

  it("has a storage that counts and lists its keys as a browser's does", async () => {
    const { memoryStorage } = await import("./example-storage");
    const kept = memoryStorage([["a", "1"]]);
    kept.setItem("getItem", "x");
    kept.setItem("b", "2");
    kept.removeItem("a");
    expect([kept.length, kept.key(1), kept.getItem("getItem"), kept.getItem("a")]).toEqual([2, "b", "x", null]);
    kept.clear();
    expect(kept.length).toBe(0);
  });
});
