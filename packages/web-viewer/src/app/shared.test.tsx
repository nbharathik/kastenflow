// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { MemoryStore } from "../store/store";
import { CaptureScreen } from "./CaptureScreen";
import { AppContext, type App } from "./context";
import { Prefs } from "./prefs";
import { Session } from "./session";
import { SettingsScreen } from "./SettingsScreen";
import { keepShared, Shared } from "./shared";

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
afterEach(cleanup);

async function page(store = new MemoryStore(), typed = "") {
  const own = new MemoryStore();
  const session = new Session({ own, pictures: new MemoryStore(), engine: () => ({}) as never, github: () => ({}) as never });
  const prefs = new Prefs(own, () => undefined);
  if (typed) prefs.setDraft({ text: typed, journal: false });
  const shared = new Shared(store, prefs);
  await shared.start();
  return { store, own, prefs, app: { session, prefs, shared, nav: { subscribe: () => () => undefined }, open: "" } as unknown as App };
}
const show = (app: App, what = <CaptureScreen shown />) => render(<AppContext.Provider value={app}>{what}</AppContext.Provider>);
const press = (name: string, n = 0) => act(async () => fireEvent.click(screen.getAllByRole("button", { name })[n]!));

it("shows what was shared and puts it into the note box only when asked", async () => {
  const store = new MemoryStore();
  await keepShared(store, { title: "Harbour times", url: "https://example.com/harbour" });
  const { app, own, prefs } = await page(store, "My own thought");
  show(app);
  const box = screen.getByRole<HTMLTextAreaElement>("textbox");
  expect(box.value).toBe("My own thought");
  expect(screen.getByRole("region", { name: "Shared with you" }).textContent).toContain("https://example.com/harbour");
  await press("Add");
  expect(box.value).toBe("My own thought\n\nHarbour times\nhttps://example.com/harbour");
  expect(screen.queryByRole("region", { name: "Shared with you" })).toBeNull();
  expect(await store.all("shared")).toEqual([]);
  // It is on the device as a draft before it goes from here.
  expect(JSON.stringify(await own.all("drafts"))).toContain("Harbour times");
  expect(prefs.getDraft().text).toContain("Harbour times");
});

it("discards one and keeps the others, also those of an earlier visit", async () => {
  const store = new MemoryStore();
  await store.write([{ table: "shared", key: "last", value: { title: "", text: "Kept by an earlier version", url: "" } }]);
  await keepShared(store, { text: "One" });
  await keepShared(store, { text: "Two" });
  await keepShared(store, { text: "  " });
  const { app } = await page(store);
  show(app);
  expect(screen.getAllByRole("button", { name: "Discard" })).toHaveLength(3);
  await press("Discard", 1);
  expect(JSON.stringify(await store.all("shared"))).not.toContain("One");
  const again = new Shared(store, app.prefs);
  await again.start();
  expect(again.get().map(({ text }) => text)).toEqual(["Kept by an earlier version", "Two"]);
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("");
});

it("adds one once, when another tab was quicker", async () => {
  const store = new MemoryStore();
  await keepShared(store, { text: "Once" });
  const [one, two] = [await page(store), await page(store)];
  await one.app.shared.add(one.app.shared.get()[0]!);
  await two.app.shared.add(two.app.shared.get()[0]!);
  expect([one.prefs.getDraft().text, two.prefs.getDraft().text, two.app.shared.get()]).toEqual(["Once", "", []]);
});

it("keeps only so many, the earliest", async () => {
  const store = new MemoryStore();
  for (let i = 0; i < 60; i++) await keepShared(store, { text: `Thought ${i}` });
  const { app } = await page(store);
  expect(app.shared.get().map(({ text }) => text)).toEqual(Array.from({ length: 50 }, (_, i) => `Thought ${i}`));
});

it("says before signing out what would be lost and what stays", async () => {
  const store = new MemoryStore();
  await keepShared(store, { text: "Not added yet" });
  const { app } = await page(store);
  show(app, <SettingsScreen />);
  await press("Sign out and forget this device");
  const words = screen.getByRole("dialog").textContent;
  expect(words).toContain("What another app shared and you have not added is lost too.");
  expect(words).not.toContain("What you have typed");
  expect(words).toContain("browser's history");
});
