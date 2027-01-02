// A person's keys outlive the commands they were set for.

import { beforeEach, expect, it, vi } from "vitest";

import { DEFAULT_KEYS } from "./keymap";

beforeEach(() => localStorage.clear());

/** The keys as the window starts, with these saved. */
async function start(saved: object) {
  localStorage.setItem("kasten.keys", JSON.stringify(saved));
  vi.resetModules();
  return (await import("./store")).useKeys.getState();
}

it("runs “New page” with the key that was set for “New project”, beside its own", async () => {
  const keys = await start({ "new-project": ["Mod+Alt+P"], search: ["Mod+Shift+K"] });
  expect(keys.keymap["new-page"]).toEqual([...DEFAULT_KEYS["new-page"]!, "Mod+Alt+P"]);
  expect(keys.lookup.get("Mod+Alt+P")).toBe("new-page");
  expect(keys.overrides["new-project"]).toBeUndefined();
  expect(keys.overrides.search).toEqual(["Mod+Shift+K"]);
});

it("adds it to the key a person gave “New page”, and leaves that alone where the other had none", async () => {
  expect((await start({ "new-page": ["Alt+N"], "new-project": ["Mod+Alt+P"] })).keymap["new-page"]).toEqual(["Alt+N", "Mod+Alt+P"]);
  const none = await start({ "new-project": [] });
  expect(none.keymap["new-page"]).toEqual(DEFAULT_KEYS["new-page"]);
  expect(none.overrides).toEqual({});
});
