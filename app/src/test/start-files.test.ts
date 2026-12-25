import { describe, expect, it } from "vitest";

import { startFileOf, type ModuleInfo } from "../../start-files";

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
