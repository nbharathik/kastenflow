// A vault whose folder moved keeps its tabs, favourites and unsaved words, and never gives them to another vault for good.

import { beforeEach, describe, expect, it } from "vitest";

import { setFileRoot } from "../../lib/vault/file-url";
import { followVault } from "./moved-vault";
import { keepUnsaved, leftUnsaved, nextRun, writeUnsavedNow } from "./page/unsaved";
import { keep, kept, openVaultWindow } from "./vault-window";

/** As at a start of the app with the vault `id` in `folder`. */
function start(id: string | null, folder: string) {
  setFileRoot(folder);
  nextRun();
  followVault(id, folder);
  openVaultWindow(folder);
}
const type = (path: string, body: string) => {
  keepUnsaved(path, { body, base: "h", id: null, at: 1 });
  writeUnsavedNow();
};
const words = () => leftUnsaved().map((one) => [one.path, one.body]);

beforeEach(() => {
  localStorage.clear();
  // No test starts in the folder the one before ended in.
  openVaultWindow("/none");
});

describe("a vault that is in another folder now", () => {
  it("has what the window kept for it, and the words that were not saved", () => {
    start("A", "/notes");
    keep({ favourites: ["library/a.md"] });
    type("library/a.md", "Not saved");
    start("A", "/moved/notes");
    expect(kept()).toMatchObject({ favourites: ["library/a.md"] });
    expect(words()).toEqual([["library/a.md", "Not saved"]]);
    // And back.
    keep({ favourites: ["library/b.md"] });
    start("A", "/third");
    expect(kept()).toMatchObject({ favourites: ["library/b.md"] });
    keep({ favourites: ["library/c.md"] });
    start("A", "/notes");
    expect(kept()).toMatchObject({ favourites: ["library/c.md"] });
  });

  it("has its reviews and lists as they were set up, and leaves those of other vaults", () => {
    localStorage.setItem("kasten.reviews", JSON.stringify({ "/notes": { day: 5 }, "/other": { day: 1 } }));
    start("A", "/notes");
    start("A", "/moved/notes");
    expect(JSON.parse(localStorage.getItem("kasten.reviews")!)).toMatchObject({ "/moved/notes": { day: 5 }, "/other": { day: 1 } });
    expect(localStorage.getItem("kasten.projects-hub")).toBeNull();
  });

  it("finds its own again after another vault was made where it was", () => {
    start("A", "/notes");
    keep({ favourites: ["library/a.md"] });
    type("library/a.md", "Of A");
    start("B", "/notes");
    keep({ favourites: ["library/b.md"] });
    start("A", "/elsewhere");
    expect(kept()).toMatchObject({ favourites: ["library/a.md"] });
    expect(words()).toEqual([["library/a.md", "Of A"]]);
    start("B", "/notes");
    expect(kept()).toMatchObject({ favourites: ["library/b.md"] });
  });

  it("takes nothing from a vault that is elsewhere, and keeps what it had where another was", () => {
    start("A", "/notes");
    keep({ favourites: ["library/a.md"] });
    start("B", "/work");
    expect(kept()?.favourites).toBeUndefined();
    keep({ favourites: ["library/b.md"] });
    start(null, "/notes");
    start("A", "/notes");
    expect(kept()).toMatchObject({ favourites: ["library/a.md"] });
    start("A", "/work");
    expect(kept()).toMatchObject({ favourites: ["library/a.md"] });
    start("B", "/old work");
    expect(kept()).toMatchObject({ favourites: ["library/b.md"] });
  });
});
