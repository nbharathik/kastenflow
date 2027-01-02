// Home as a page of one's own: made out of what Home shows, another page put in
// its place, and the way back to the usual Home.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { homePage } from "../workspace/home-page";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { editHome, putHome, usualHome } from "./own-home";

const state = () => useWorkspace.getState();
const own = () => homePage(state().notes)?.path ?? null;
const at = (path: string) => state().notes.find((n) => n.path === path)!;
const last = () => state().toasts.at(-1)!;
let vault: MemoryVault;

async function open(files: Record<string, string>) {
  vault = new MemoryVault(files);
  await state().connect({ client: vault });
}

beforeEach(async () => {
  localStorage.clear();
  usePrefs.setState({ homeSections: null, newTabs: false });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
  await open({ "library/a.md": "---\ntitle: Alpha\n---\nA\n", "library/b.md": "---\ntitle: Beta\n---\nB\n" });
});

describe("Edit Home as a page", () => {
  it("makes a page with the parts Home shows, as wide as the window, and shows it", async () => {
    usePrefs.setState({ homeSections: ["schedule", "projects"] });
    await editHome();
    expect(own()).toBe("library/home.md");
    expect(state().place).toEqual({ view: "page", path: "library/home.md" });
    const { text, meta } = await vault.read("library/home.md");
    expect(text).toContain("![[#view:Quick note]]");
    expect(text).toContain("![[#view:Today]]");
    expect(text).toContain("![[#view:Projects]]");
    expect(text).not.toContain("Needs you");
    expect(text).toMatch(/^width: full$/m);
    expect(meta.title).toBe("Home");
    expect(last().text).toContain("Home is a page you can edit now");
  });

  it("is called My Home where a page is called Home already", async () => {
    await open({ "library/house.md": "---\ntitle: home\n---\nAbout the house.\n" });
    await editHome();
    expect(at(own()!).title).toBe("My Home");
  });

  it("opens the one there is the next time, and makes no second", async () => {
    await editHome();
    state().openPath("library/a.md");
    const pages = state().notes.length;
    useWorkspace.setState({ toasts: [] });
    await editHome();
    expect(state().notes).toHaveLength(pages);
    expect(state().place.path).toBe("library/home.md");
    expect(state().toasts).toEqual([]);
  });

  it("takes it back with Undo, and not once something is written in it", async () => {
    await editHome();
    await last().action!.run();
    expect(own()).toBeNull();
    expect(state().place).toEqual({ view: "home" });

    await editHome();
    const undo = last().action!;
    const made = own()!;
    await vault.saveBody(made, "Mine.\n", (await vault.read(made)).hash);
    await undo.run();
    expect(own()).toBe(made);
    expect(last().text).toContain("Not undone, because it changed since");
  });

  it("says so where the page cannot be made, and Home stays as it is", async () => {
    vi.spyOn(vault, "create").mockRejectedValueOnce(new Error("The disk is full"));
    await editHome();
    expect(own()).toBeNull();
    expect(state().place).toEqual({ view: "home" });
    expect(last().text).toBe("Home could not be made a page: The disk is full");
  });
});

describe("Use as Home", () => {
  it("puts a page in Home's place, and the one that was there stays as a page", async () => {
    await editHome();
    expect(await putHome(at("library/a.md"))).toBe(true);
    expect(own()).toBe("library/a.md");
    expect(at("library/home.md").props).not.toHaveProperty("home");
    expect(last().text).toBe("“Alpha” is your Home now");
    await last().action!.run();
    expect(own()).toBe("library/home.md");
    expect((await vault.read("library/a.md")).text).toBe("---\ntitle: Alpha\n---\nA\n");
  });

  it("leaves one page that says it is Home, also where another computer made a second", async () => {
    for (const path of ["library/a.md", "library/b.md"]) state().noteChanged((await vault.updateProps(path, { home: true })).meta);
    await putHome(at("library/b.md"));
    expect(state().notes.filter((n) => n.props.home === true).map((n) => n.path)).toEqual(["library/b.md"]);
  });

  it("goes back to the usual Home in every tab that shows the page, which stays", async () => {
    await editHome();
    state().openPath("library/a.md", "tab");
    state().splitRight({ view: "home" });
    await usualHome();
    expect(own()).toBeNull();
    expect(state().layout.panes.map((pane) => pane.tabs.map((t) => t.place.path ?? t.place.view))).toEqual([["home", "library/a.md"], ["home"]]);
    expect(at("library/home.md")).toBeTruthy();
    expect(last().text).toBe("This is the usual Home again. “Home” stays, as a page like any other");
    await last().action!.run();
    expect(own()).toBe("library/home.md");
    expect(state().layout.panes.map((pane) => pane.tabs.map((t) => t.place.path ?? t.place.view))).toEqual([["library/home.md", "library/a.md"], ["library/home.md"]]);
  });

  it("says why it did not work, and changes nothing", async () => {
    vi.spyOn(vault, "updateProps").mockRejectedValueOnce(new Error("The file is locked"));
    expect(await putHome(at("library/a.md"))).toBe(false);
    expect(own()).toBeNull();
    expect(last().text).toBe("The file is locked");
  });
});
