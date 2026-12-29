// Typing not yet written is kept on this computer until it is, and goes
// back only into the note it was typed in.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setFileRoot } from "../../../lib/vault/file-url";
import type { NoteFile } from "../../../lib/vault/types";
import { forgetLeft, forgetLegacy, keepUnsaved, leftUnsaved, legacyUnsavedFor, nextRun, putBackLeft, shownLeft, sweepUnsaved, toRestore, unsavedFor, writeUnsavedNow, type Unsaved } from "./unsaved";

const note = (hash: string, id: string | null = "01K5Y2WE1C0MEPAGE000000001") => ({ hash, meta: { id } }) as unknown as NoteFile;
const typed = (over: Partial<Unsaved> = {}): Unsaved => ({ body: "Typed\n", base: "h1", id: "01K5Y2WE1C0MEPAGE000000001", at: Date.now(), ...over });
const MONTH = 31 * 24 * 3600_000;
/** Words of two months ago that the person was told of a month ago. */
const longSeen = () => typed({ at: Date.now() - 2 * MONTH, seen: Date.now() - MONTH });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  writeUnsavedNow();
  setFileRoot(null);
  nextRun();
  vi.useRealTimers();
});

describe("unsaved typing", () => {
  it("reaches storage a moment after typing, or at once when the window goes", () => {
    keepUnsaved("library/notes.md", typed());
    expect(unsavedFor("library/notes.md")?.body).toBe("Typed\n");
    expect(localStorage.getItem("kasten.unsaved:\u0000library/notes.md")).toBeNull();
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem("kasten.unsaved:\u0000library/notes.md")!).body).toBe("Typed\n");

    keepUnsaved("library/notes.md", null);
    writeUnsavedNow();
    expect(localStorage.getItem("kasten.unsaved:\u0000library/notes.md")).toBeNull();
    expect(unsavedFor("library/notes.md")).toBeNull();
  });

  it("leaves what another window keeps for the same page when this one has saved", () => {
    const at = "kasten.unsaved:\u0000library/notes.md";
    const theirs = JSON.stringify(typed({ body: "Theirs\n", at: 42 }));
    expect(unsavedFor("library/notes.md")).toBeNull();
    localStorage.setItem(at, theirs);
    keepUnsaved("library/notes.md", null);
    writeUnsavedNow();
    expect(localStorage.getItem(at)).toBe(theirs);
    // Once it was read here it is this window's to save, and to forget.
    expect(unsavedFor("library/notes.md")?.body).toBe("Theirs\n");
    keepUnsaved("library/notes.md", null);
    writeUnsavedNow();
    expect(localStorage.getItem(at)).toBeNull();
  });

  it("goes back into the note it was typed in, and nowhere else", () => {
    expect(toRestore(typed(), note("h1"), "Saved\n")).toBe("restore");
    // The note changed since: its save joins the two or keeps a copy.
    expect(toRestore(typed(), note("h2"), "Saved\n")).toBe("restore");
    expect(toRestore(typed(), note("h2"), "Typed\n")).toBe("forget");
    // Another vault's note at the same path.
    expect(toRestore(typed(), note("h2", "01K5OTHERNOTE0000000000000"), "Saved\n")).toBe("leave");
    expect(toRestore(typed({ id: null }), note("h2", null), "Saved\n")).toBe("leave");
    expect(toRestore(null, note("h1"), "Saved\n")).toBe("leave");
  });

  it("forgets what the person was shown a month ago, and what isn't its own shape; nothing goes before it was shown", () => {
    localStorage.setItem("kasten.unsaved:\u0000old.md", JSON.stringify(typed({ at: Date.now() - 12 * MONTH })));
    expect(unsavedFor("old.md")?.body).toBe("Typed\n");
    localStorage.setItem("kasten.unsaved:\u0000old.md", JSON.stringify(longSeen()));
    expect(unsavedFor("old.md")).toBeNull();
    expect(localStorage.getItem("kasten.unsaved:\u0000old.md")).toBeNull();
    localStorage.setItem("kasten.unsaved:\u0000odd.md", "{not json");
    expect(unsavedFor("odd.md")).toBeNull();
    localStorage.setItem("kasten.unsaved:\u0000odd.md", JSON.stringify({ body: 3 }));
    expect(unsavedFor("odd.md")).toBeNull();
  });

  it("takes one Windows folder written two ways for one vault, and still finds a draft kept under the old spelling", () => {
    const spelled = "kasten.unsaved:C:\\Vault\\\u0000library/notes.md";
    setFileRoot("C:\\Vault\\");
    localStorage.setItem(spelled, JSON.stringify(typed({ body: "Old spelling\n" })));
    expect(unsavedFor("library/notes.md")?.body).toBe("Old spelling\n");
    // Kept again, it goes under the one key, and forgetting it clears both.
    keepUnsaved("library/notes.md", typed({ body: "New spelling\n" }));
    writeUnsavedNow();
    setFileRoot("c:/vault");
    expect(unsavedFor("library/notes.md")?.body).toBe("New spelling\n");
    setFileRoot("C:\\Vault\\");
    keepUnsaved("library/notes.md", null);
    writeUnsavedNow();
    expect(localStorage.getItem(spelled)).toBeNull();
    expect(unsavedFor("library/notes.md")).toBeNull();
    // A folder that is not a Windows one keeps its spelling: case counts there.
    setFileRoot("/Vault");
    keepUnsaved("a.md", typed());
    writeUnsavedNow();
    setFileRoot("/vault");
    expect(unsavedFor("a.md")).toBeNull();
  });

  it("sweeps what was shown a month ago in any shape of key, and never what the person was not shown", () => {
    const old = Date.now() - 12 * MONTH;
    localStorage.setItem("kasten.unsaved:library/legacy-old.md", JSON.stringify(longSeen()));
    localStorage.setItem("kasten.unsaved:\u0000library/old.md", JSON.stringify(longSeen()));
    localStorage.setItem("kasten.unsaved:library/legacy-new.md", JSON.stringify(typed({ body: "Recent\n" })));
    localStorage.setItem("kasten.unsaved:\u0000library/never-shown.md", JSON.stringify(typed({ at: old })));
    localStorage.setItem("kasten.unsaved:\u0000library/shown-now.md", JSON.stringify(typed({ at: old, seen: Date.now() })));
    localStorage.setItem("kasten.unsaved:\u0000library/new.md", JSON.stringify(typed()));
    localStorage.setItem("kasten.unsaved:library/odd.md", "{not json");
    localStorage.setItem("elsewhere", JSON.stringify({ at: old }));
    expect(sweepUnsaved()).toBe(2);
    expect(localStorage.getItem("kasten.unsaved:library/legacy-old.md")).toBeNull();
    expect(localStorage.getItem("kasten.unsaved:\u0000library/old.md")).toBeNull();
    expect(localStorage.getItem("kasten.unsaved:library/legacy-new.md")).not.toBeNull();
    expect(localStorage.getItem("kasten.unsaved:\u0000library/never-shown.md")).not.toBeNull();
    expect(localStorage.getItem("kasten.unsaved:\u0000library/shown-now.md")).not.toBeNull();
    expect(localStorage.getItem("kasten.unsaved:\u0000library/new.md")).not.toBeNull();
    expect(localStorage.getItem("kasten.unsaved:library/odd.md")).not.toBeNull();
    expect(localStorage.getItem("elsewhere")).not.toBeNull();
  });

  it("clears expired drafts when storage is full, and gives up a write it cannot make room for rather than remove a recent draft", () => {
    localStorage.setItem("kasten.unsaved:library/legacy-old.md", JSON.stringify(longSeen()));
    const real = Storage.prototype.setItem;
    let full = true;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, name: string, value: string) {
      if (full && name.includes("notes.md")) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, name, value);
    });
    keepUnsaved("library/notes.md", typed({ body: "Fits after the sweep\n" }));
    // Full until the expired draft is gone.
    spy.mockImplementation(function (this: Storage, name: string, value: string) {
      if (full && localStorage.getItem("kasten.unsaved:library/legacy-old.md") !== null) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, name, value);
    });
    expect(writeUnsavedNow()).toBe(true);
    expect(localStorage.getItem("kasten.unsaved:library/legacy-old.md")).toBeNull();
    expect(unsavedFor("library/notes.md")?.body).toBe("Fits after the sweep\n");
    // Nothing expired to clear: the write is given up, and a recent draft is never removed for it.
    localStorage.setItem("kasten.unsaved:library/recent.md", JSON.stringify(typed({ body: "Recent\n" })));
    spy.mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    keepUnsaved("library/other.md", typed({ body: "No room\n" }));
    // Says so: the words are only in the window then.
    expect(writeUnsavedNow()).toBe(false);
    expect(localStorage.getItem("kasten.unsaved:library/recent.md")).not.toBeNull();
    full = false;
    spy.mockRestore();
  });

  it("writes a very large draft when the window is idle, and a small one on time", () => {
    const idle = vi.fn((run: () => void) => run());
    vi.stubGlobal("requestIdleCallback", idle);
    keepUnsaved("small.md", typed());
    vi.advanceTimersByTime(300);
    expect(idle).not.toHaveBeenCalled();
    expect(unsavedFor("small.md")?.body).toBe("Typed\n");
    keepUnsaved("big.md", typed({ body: "x".repeat(250_000) }));
    vi.advanceTimersByTime(300);
    expect(idle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(idle).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("kasten.unsaved:\u0000big.md")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("offers a draft kept before 1.2.5 only through its own door, and only once", () => {
    localStorage.setItem("kasten.unsaved:library/old.md", JSON.stringify(typed({ body: "Old\n" })));
    expect(legacyUnsavedFor("library/old.md")?.body).toBe("Old\n");
    expect(unsavedFor("library/old.md")).toBeNull();
    forgetLegacy("library/old.md");
    expect(legacyUnsavedFor("library/old.md")).toBeNull();
    localStorage.setItem("kasten.unsaved:library/month.md", JSON.stringify(longSeen()));
    expect(legacyUnsavedFor("library/month.md")).toBeNull();
  });

  it("keeps drafts apart by vault and never applies or deletes one that names another vault", () => {
    setFileRoot("/vault-a");
    keepUnsaved("library/notes.md", typed());
    writeUnsavedNow();
    expect(unsavedFor("library/notes.md")?.body).toBe("Typed\n");
    // An old draft (keyed by path only) is left in storage and offered to no vault.
    localStorage.setItem("kasten.unsaved:library/old.md", JSON.stringify(typed({ body: "Old\n" })));
    expect(unsavedFor("library/old.md")).toBeNull();
    expect(localStorage.getItem("kasten.unsaved:library/old.md")).not.toBeNull();

    setFileRoot("/vault-b");
    expect(unsavedFor("library/notes.md")).toBeNull();
    keepUnsaved("library/notes.md", null);
    writeUnsavedNow();
    setFileRoot("/vault-a");
    expect(unsavedFor("library/notes.md")?.body).toBe("Typed\n");
  });

  it("lists what an earlier run left in this vault, and not what this one keeps or another vault's", () => {
    setFileRoot("/vault-b");
    keepUnsaved("library/other.md", typed());
    setFileRoot("/vault-a");
    keepUnsaved("library/plan.md", typed({ title: "Plan", at: 1 }));
    keepUnsaved("library/list.md", typed({ title: "List", at: 2 }));
    writeUnsavedNow();
    localStorage.setItem("kasten.unsaved:library/before.md", JSON.stringify(typed({ at: 3 })));
    expect(leftUnsaved().map((left) => left.path)).toEqual(["library/before.md"]);
    nextRun();
    expect(leftUnsaved().map((left) => left.path)).toEqual(["library/before.md", "library/list.md", "library/plan.md"]);
    // Typed in again: it is that page's to save.
    keepUnsaved("library/list.md", typed({ body: "More\n" }));
    expect(leftUnsaved().map((left) => left.path)).toEqual(["library/before.md", "library/plan.md"]);

    const plan = leftUnsaved()[1]!;
    expect(plan.title).toBe("Plan");
    const now = Date.now();
    shownLeft([plan], now);
    expect(leftUnsaved()[1]).toMatchObject({ body: "Typed\n", seen: now });
    forgetLeft(plan);
    expect(leftUnsaved().map((left) => left.path)).toEqual(["library/before.md"]);
    putBackLeft(plan);
    expect(leftUnsaved()[1]).toMatchObject({ path: "library/plan.md", body: "Typed\n" });
  });

  it("gives back a title that was typed and not saved, also when the text is the same", () => {
    expect(toRestore(typed({ retitled: "Trip" }), note("h1"), "Typed\n")).toBe("restore");
  });
});
