import { beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta, RelatedNote } from "../../lib/vault/types";
import { openVaultWindow } from "../workspace/vault-window";
import { listed, offers, pairOf, withoutLine } from "./belongs";
import { MOST_PAIRS, useTurnedDown } from "./turned-down";

const note = (name: string, extra: Partial<NoteMeta> = {}): NoteMeta => ({
  path: `library/${name.toLowerCase()}.md`, id: name, title: name, kind: "page", icon: null, cover: null, parent: null, project: null, tags: [],
  modified: 0, created: null, updated: null, excerpt: "", words: 0, props: {}, locked: false, ...extra,
});
const alike = (of: NoteMeta, extra: Partial<RelatedNote> = {}): RelatedNote => ({ path: of.path, title: of.title, icon: null, shared: ["tide", "moon", "salt"], linked: false, ...extra });

const page = note("Page");
const [a, b, c, d] = [note("A"), note("B"), note("C"), note("D")];
const titles = (body: string, found: RelatedNote[], notes: NoteMeta[], down = new Set<string>(), of = page) => offers(of, body, found, [of, ...notes], down).map((o) => o.note.title);

describe("what is offered", () => {
  it("is three pages at most, in the order they are alike", () => {
    expect(titles("Text", [alike(b), alike(a), alike(c), alike(d)], [a, b, c, d])).toEqual(["B", "A", "C"]);
  });

  it("leaves out what is linked, in the vault or in the text being written, and what shares too little", () => {
    expect(titles("See [[B]].", [alike(a, { linked: true }), alike(b), alike(c, { shared: ["tide", "moon"] }), alike(d)], [a, b, c, d])).toEqual(["D"]);
  });

  it("leaves out parents, sub-pages, the own project's home, days, templates, chats and pages that are gone", () => {
    const own = note("Own", { parent: "A", project: "p" });
    const around = [a, note("Child", { parent: "Own" }), note("Home", { kind: "project", project: "p" }), note("Day", { kind: "journal" }), note("Form", { kind: "template" }), note("Talk", { kind: "chat" }), d];
    expect(titles("Text", [...around, b].map((n) => alike(n)), around, new Set(), own)).toEqual(["D"]);
  });

  it("leaves out what was turned down, from either side", () => {
    expect(titles("Text", [alike(a), alike(b)], [a, b], new Set([pairOf(a, page)]))).toEqual(["B"]);
    expect(pairOf(a, page)).toBe(pairOf(page, a));
  });

  it("is nothing for a blank page, a day, a project's home, a template and a chat", () => {
    expect(titles(" \n", [alike(a)], [a])).toEqual([]);
    for (const kind of ["journal", "project", "template", "chat"]) expect(titles("Text", [alike(a)], [a], new Set(), note("X", { kind }))).toEqual([]);
  });

  it("names the words", () => expect(listed(["tide", "moon", "salt"])).toBe("tide, moon and salt"));
});

describe("taking a link out again", () => {
  const LINE = "- [[A]]";
  it("takes the heading made for it too, and gives back the text as it was", () => {
    expect(withoutLine("Text\n\n## Related\n\n- [[A]]\n", LINE, "## Related")).toBe("Text\n");
  });
  it("keeps the heading while something else stands under it, and all that was written since", () => {
    expect(withoutLine("Text\n\n## Related\n\n- [[A]]\n- [[B]]\n", LINE, "## Related")).toBe("Text\n\n## Related\n\n- [[B]]\n");
    expect(withoutLine("Text\n\n## Related\n\n- [[A]]\n\nMore\n", LINE, "## Related")).toBe("Text\n\n## Related\n\n\nMore\n");
    expect(withoutLine("Text\n\n## Related\n\n- [[A]]\n\n## Next\n\nMore\n", LINE, "## Related")).toBe("Text\n\n## Next\n\nMore\n");
  });
  it("keeps a heading that was there before", () => {
    expect(withoutLine("## Related\n\n- [[A]]\n", LINE, null)).toBe("## Related\n\n");
  });
  it("finds nothing when the line was changed", () => expect(withoutLine("- [[A]] and why\n", LINE, null)).toBeNull());
});

describe("what was turned down", () => {
  beforeEach(() => localStorage.clear());

  it("is remembered for each vault, and can be taken back", () => {
    openVaultWindow("/one");
    const store = useTurnedDown.getState();
    store.load();
    store.add("a\nb");
    store.add("a\nc");
    store.remove("a\nc");
    openVaultWindow("/two");
    store.load();
    expect([...useTurnedDown.getState().pairs]).toEqual([]);
    openVaultWindow("/one");
    store.load();
    expect([...useTurnedDown.getState().pairs]).toEqual(["a\nb"]);
  });

  it("drops the oldest once there are many", () => {
    openVaultWindow("/many");
    const store = useTurnedDown.getState();
    store.load();
    for (let i = 0; i <= MOST_PAIRS; i++) store.add(`p${i}`);
    const { pairs } = useTurnedDown.getState();
    expect(pairs.size).toBe(MOST_PAIRS);
    expect(pairs.has("p0")).toBe(false);
  });
});
