import { describe, expect, it } from "vitest";

import { startFileOf, type ModuleInfo } from "../../start-files";
import config from "../../vite.config.ts?raw";

/** `imports` by module: what it loads at once, and after `later` what it loads on demand. */
const graph =
  (imports: Record<string, { now?: string[]; later?: string[] }>): ModuleInfo =>
  (id) => {
    const at = imports[id];
    return at ? { importedIds: at.now ?? [], dynamicallyImportedIds: at.later ?? [] } : null;
  };

describe("the files a window starts with", () => {
  const info = graph({
    "index.html": { now: ["app"] },
    "capture.html": { now: ["capture"] },
    app: { now: ["react", "store", "dialog"], later: ["editor"] },
    capture: { now: ["react"], later: ["dialog"] },
    editor: { now: ["react", "formula"] },
    dialog: { now: ["focus"] },
  });
  const at = startFileOf({ main: "index.html", capture: "capture.html" }, info);
  const file = (id: string) => at.get(id)?.file;

  it("puts modules together when the same windows need them in the same way", () => {
    expect(file("react")).toBe("main-capture");
    expect([file("app"), file("store")]).toEqual(["main", "main"]);
    // The capture window opens the dialog later, and must not load the whole app for it.
    expect([file("dialog"), file("focus")]).toEqual(["main-capture-later", "main-capture-later"]);
  });

  it("leaves what no window needs at its start as it is", () => {
    expect([at.has("editor"), at.has("formula")]).toEqual([false, false]);
  });

  it("needs a module's imports wherever it needs the module, so no two files import each other", () => {
    for (const [id, { needs }] of at) for (const next of info(id)?.importedIds ?? []) expect(at.get(next)!.needs).toBeGreaterThanOrEqual(needs);
  });
});

describe("the files the views come in", () => {
  const info = graph({
    "index.html": { now: ["app"] },
    "presenter.html": { now: ["show"] },
    app: { now: ["react"], later: ["page", "deck", "home", "chat"] },
    show: { now: ["react"], later: ["ink"] },
    page: { now: ["react", "editor", "title"], later: ["formula"] },
    deck: { now: ["editor", "slides", "title"] },
    home: { now: ["title", "list"] },
    slides: { now: ["ink"] },
    chat: { now: ["title", "talk"] },
  });
  const at = startFileOf({ main: "index.html", presenter: "presenter.html" }, info, { page: ["page"], deck: ["deck"], home: ["home", "list"] });
  const file = (id: string) => at.get(id)?.file;

  it("holds together what exactly the same views need", () => {
    expect([file("page"), file("deck"), file("slides"), file("home"), file("list")]).toEqual(["page", "deck", "deck", "home", "home"]);
    expect([file("editor"), file("title")]).toEqual(["page-deck", "page-deck-home"]);
  });

  it("leaves a window's start as it is, and what a view loads on demand by itself", () => {
    expect([file("app"), file("react")]).toEqual(["main", "main-presenter"]);
    expect([at.has("formula"), at.has("chat"), at.has("talk")]).toEqual([false, false, false]);
  });

  it("keeps apart what a package only mentions", () => {
    const apart = startFileOf({ main: "index.html", presenter: "presenter.html" }, info, { deck: ["deck"] }, /^ink$/);
    expect([apart.has("ink"), apart.get("slides")?.file]).toEqual([false, "deck"]);
  });

  it("does not make another window load a view for one part of it", () => {
    expect(file("ink")).toBe("deck-presenter-later");
  });

  it("puts a module's imports in the same file or in one that comes before it", () => {
    for (const [id, { file: own, needs }] of at)
      for (const next of info(id)?.importedIds ?? []) expect(at.get(next)!.file === own || at.get(next)!.needs > needs).toBe(true);
  });
});

describe("the views named in vite.config.ts", () => {
  it("are all there, so that the app can be built", () => {
    const files = Object.keys(import.meta.glob("../features/**/*.tsx"));
    const named = [...config.matchAll(/: at\(([^)]*)\)/g)].flatMap(([, names]) => [...names!.matchAll(/"([^"]+)"/g)].map(([, name]) => name!));
    expect(named.length).toBeGreaterThan(15);
    expect(named.filter((name) => !files.includes(`../features/${name}.tsx`))).toEqual([]);
  });
});
