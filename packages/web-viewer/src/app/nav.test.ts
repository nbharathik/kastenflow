import { describe, expect, it } from "vitest";

import { Nav } from "./nav";
import { fromHash, toHash, type Route } from "./routes";

/** A browser's history, with only what the page uses of it. */
function browser(hash = "") {
  const entries: { state: unknown; hash: string }[] = [{ state: null, hash }];
  let at = 0;
  let heard: ((event: { state: unknown }) => void) | undefined;
  return {
    entries,
    location: { get hash() { return entries[at]!.hash; } },
    history: {
      get state() { return entries[at]!.state; },
      pushState: (state: unknown, _: string, url: string) => void entries.splice(++at, entries.length, { state, hash: url }),
      replaceState: (state: unknown, _: string, url: string) => void (entries[at] = { state, hash: url }),
      go: (by: number) => {
        at = Math.max(0, Math.min(entries.length - 1, at + by));
        heard?.({ state: entries[at]!.state });
      },
    },
    addEventListener: (_: string, listener: typeof heard) => (heard = listener),
    type: (url: string) => (entries.splice(++at, entries.length, { state: null, hash: url }), heard?.({ state: null })),
    get at() { return at; },
  };
}
const shown = (nav: Nav) => toHash(nav.route);

describe("addresses", () => {
  it("come back as the screens they were made from", () => {
    const routes: Route[] = [{ at: "tasks" }, { at: "list", id: "inbox" }, { at: "note", id: "library/a b?#%é.md", heading: "Day 2 & more" }, { at: "tag", id: "a/b" }, { at: "settings" }, { at: "file", id: "x/y.pdf" }];
    for (const route of routes) expect(fromHash(toHash(route))).toEqual(route);
    for (const odd of ["", "#", "#/nothing", "#/note/", "#/list/evil", "#/%zz", "javascript:alert(1)"]) expect(fromHash(odd)).toEqual({ at: "capture" });
  });
});

describe("moving about", () => {
  it("goes back the way it came, with the browser's Back too", () => {
    const window = browser();
    const nav = new Nav(window);
    nav.tab("notes");
    nav.go({ at: "list", id: "inbox" });
    nav.go({ at: "note", id: "inbox/a.md" });
    expect(nav.get().places.map((p) => p.route.at)).toEqual(["capture", "notes", "list", "note"]);
    const list = nav.get().places[2]!.key;
    window.history.go(-1);
    expect([shown(nav), nav.get().way, nav.get().places.at(-1)!.key]).toEqual(["#/list/inbox", "back", list]);
    nav.back();
    nav.back();
    expect(shown(nav)).toBe("#/capture");
    expect(window.at).toBe(0);
  });

  it("does not pile up steps when tapping through the tabs", () => {
    const window = browser();
    const nav = new Nav(window);
    for (const tab of ["notes", "journal", "tasks", "notes", "search"] as const) nav.tab(tab);
    expect(window.at).toBe(1);
    nav.back();
    expect(shown(nav)).toBe("#/capture");
    nav.tab("notes");
    nav.tab("capture");
    expect(window.at).toBe(0);
  });

  it("goes to a tab's start when its tab is tapped again", () => {
    const window = browser();
    const nav = new Nav(window);
    nav.tab("notes");
    nav.go({ at: "tag", id: "trip" });
    nav.go({ at: "note", id: "a.md" });
    nav.tab("notes");
    expect([shown(nav), window.at]).toEqual(["#/notes", 1]);
  });

  it("finds its place again after a reload in the middle", () => {
    const window = browser();
    const first = new Nav(window);
    first.tab("notes");
    first.go({ at: "note", id: "a.md" });
    const nav = new Nav(window);
    expect(shown(nav)).toBe("#/note/a.md");
    nav.back();
    expect([shown(nav), nav.get().way]).toEqual(["#/notes", "back"]);
  });

  it("has somewhere to go back to from a screen opened directly, and takes a typed address", () => {
    const window = browser("#/note/a.md");
    const nav = new Nav(window);
    nav.back();
    expect(shown(nav)).toBe("#/notes");
    window.type("#/tasks");
    expect(shown(nav)).toBe("#/tasks");
    nav.back();
    expect(shown(nav)).toBe("#/notes");
  });
});
