// A view in a page as text: what is read as one, and that a change touches
// nothing but what it changes.

import { describe, expect, it } from "vitest";

import { addLinks, makeForm, plainList, readForm, reorder, takeOut, withKind, withSettings } from "./form";

const LIST = `<!-- view list -->

- [[Page one]]
- [[projects/trip/pages/plan.md|Plan]] words beside it are kept

<!-- /view -->`;
const GALLERY = `<!--  view  gallery {"zeta": 1.50, "name":"Reading","card_size":"large", "1": [1,  2]}  -->
* [[A]]

  a note under it
  - [[Not an item]]
* [[B#Part|bee]] and words
<!-- /view -->`;
const targets = (source: string) => readForm(source)!.items.map((i) => i.target);

describe("reading a view", () => {
  it("gives its kind, settings and links", () => {
    expect(readForm(LIST)).toEqual({
      kind: "list",
      settings: {},
      items: [
        { inner: "Page one", target: "Page one", label: "", raw: "- [[Page one]]" },
        { inner: "projects/trip/pages/plan.md|Plan", target: "projects/trip/pages/plan.md", label: "Plan", raw: "- [[projects/trip/pages/plan.md|Plan]] words beside it are kept" },
      ],
    });
    const form = readForm(GALLERY)!;
    expect(form.kind).toBe("gallery");
    expect(form.settings).toEqual({ zeta: 1.5, name: "Reading", card_size: "large", 1: [1, 2] });
    expect(form.items.map((i) => [i.target, i.label])).toEqual([["A", ""], ["B", "bee"]]);
    expect(form.items[0]!.raw).toBe("* [[A]]\n\n  a note under it\n  - [[Not an item]]");
  });

  it("reads board as kanban, an empty view, and Windows line ends", () => {
    expect(readForm("<!-- view board -->\n\n<!-- /view -->")).toEqual({ kind: "kanban", settings: {}, items: [] });
    expect(readForm("<!-- view list -->\n<!-- /view -->")?.items).toEqual([]);
    expect(targets(LIST.replace(/\n/g, "\r\n"))).toEqual(["Page one", "projects/trip/pages/plan.md"]);
  });

  it.each([
    ["another kind", LIST.replace("list", "calendar")],
    ["broken settings", LIST.replace("list", 'list {"name":')],
    ["settings that are no object", LIST.replace("list", "list [1]")],
    ["settings that end the comment", LIST.replace("list", 'list {"name":"a --> b"}')],
    ["an item without a link", LIST.replace("- [[Page one]]", "- Page one")],
    ["an embed", LIST.replace("- [[Page one]]", "- ![[Page one]]")],
    ["a to-do", LIST.replace("- [[Page one]]", "- [ ] [[Page one]]")],
    ["a numbered list", LIST.replace("- [[Page one]]", "1. [[Page one]]")],
    ["two lists", LIST.replace("- [[Page one]]", "* [[Page one]]")],
    ["words between", LIST.replace("- [[Page one]]\n", "- [[Page one]]\n\nWords\n\n")],
    ["a line that only goes on by habit", LIST.replace("- [[Page one]]\n", "- [[Page one]]\nwords\n")],
    ["no end", LIST.replace("<!-- /view -->", "")],
    ["one line", "<!-- view list -->"],
    ["nothing", ""],
  ])("leaves %s as ordinary blocks", (_name, source) => {
    expect(readForm(source)).toBeNull();
    expect(addLinks(source, ["X"])).toBe(source);
  });
});

describe("changing a view", () => {
  it("changes no byte when nothing changes", () => {
    for (const source of [LIST, GALLERY, LIST.replace(/\n/g, "\r\n"), GALLERY.replace(/\n/g, "\r\n")]) {
      const { kind, settings } = readForm(source)!;
      expect(withKind(source, kind)).toBe(source);
      expect(withSettings(source, settings)).toBe(source);
      expect(addLinks(source, [])).toBe(source);
      expect(takeOut(source, [])).toBe(source);
      expect(reorder(source, [0, 1])).toBe(source);
    }
    const board = "<!-- view board -->\n<!-- /view -->";
    expect(withKind(board, "kanban")).toBe(board);
  });

  it("adds links at the end or at a place, as the list writes its items", () => {
    expect(addLinks(LIST, ["Three", "path/four|Four"])).toBe(LIST.replace("are kept\n", "are kept\n- [[Three]]\n- [[path/four|Four]]\n"));
    expect(addLinks(LIST, ["First"], 0)).toBe(LIST.replace("- [[Page one]]", "- [[First]]\n- [[Page one]]"));
    expect(addLinks(GALLERY, ["C"], 1)).toBe(GALLERY.replace("* [[B#", "* [[C]]\n* [[B#"));
    const crlf = LIST.replace(/\n/g, "\r\n");
    expect(addLinks(crlf, ["Three"])).toBe(addLinks(LIST, ["Three"]).replace(/\n/g, "\r\n"));
  });

  it("keeps empty lines between items when that is how the list is written", () => {
    const loose = "<!-- view list -->\n\n- [[A]]\n\n- [[B]]\n\n<!-- /view -->";
    expect(addLinks(loose, ["C"])).toBe("<!-- view list -->\n\n- [[A]]\n\n- [[B]]\n\n- [[C]]\n\n<!-- /view -->");
    expect(takeOut(loose, [0])).toBe("<!-- view list -->\n\n- [[B]]\n\n<!-- /view -->");
  });

  it("adds a page once", () => {
    expect(addLinks(LIST, ["page ONE", "projects/trip/pages/plan|Other words"])).toBe(LIST);
    expect(targets(addLinks(LIST, ["New", "new", "New|again"]))).toEqual(["Page one", "projects/trip/pages/plan.md", "New"]);
  });

  it("writes a link that cannot break the list", () => {
    expect(targets(addLinks(LIST, ["Odd ]] title\n- [[x", "  "]))).toEqual(["Page one", "projects/trip/pages/plan.md", "Odd  title - x"]);
  });

  it("takes a link's own words along", () => {
    expect(addLinks(LIST, [{ link: "Three", words: " and *why*\n  so " }])).toBe(LIST.replace("are kept\n", "are kept\n- [[Three]] and *why* so\n"));
  });

  it("takes out one item with its words and nested lines, and nothing else", () => {
    expect(takeOut(LIST, [1])).toBe(LIST.replace("- [[projects/trip/pages/plan.md|Plan]] words beside it are kept\n", ""));
    expect(takeOut(GALLERY, [0])).toBe(GALLERY.replace("* [[A]]\n\n  a note under it\n  - [[Not an item]]\n", ""));
    const empty = takeOut(LIST, [0, 1]);
    expect(empty).toBe("<!-- view list -->\n\n<!-- /view -->");
    expect(addLinks(empty, ["A"])).toBe("<!-- view list -->\n\n- [[A]]\n\n<!-- /view -->");
  });

  it("reorders items with their words; places left out follow", () => {
    expect(reorder(LIST, [1, 0])).toBe("<!-- view list -->\n\n- [[projects/trip/pages/plan.md|Plan]] words beside it are kept\n- [[Page one]]\n\n<!-- /view -->");
    expect(targets(reorder(addLinks(LIST, ["C"]), [2, 9, 2]))).toEqual(["C", "Page one", "projects/trip/pages/plan.md"]);
    expect(reorder(reorder(GALLERY, [1, 0]), [1, 0])).toBe(GALLERY);
  });

  it("changes the kind and leaves the settings", () => {
    expect(withKind(GALLERY, "table")).toBe(GALLERY.replace("gallery", "table"));
  });

  it("changes a setting and keeps the others, unknown ones too, as written", () => {
    expect(withSettings(GALLERY, { name: "To read" })).toBe(GALLERY.replace('"Reading"', '"To read"'));
    expect(withSettings(GALLERY, { name: undefined })).toBe(GALLERY.replace(', "name":"Reading"', ""));
    expect(withSettings(GALLERY, { zeta: undefined })).toBe(GALLERY.replace('"zeta": 1.50, ', ""));
    expect(withSettings(GALLERY, { sort: [] })).toBe(GALLERY.replace("[1,  2]}", '[1,  2],"sort":[]}'));
    expect(withSettings(LIST, { name: "X" })).toBe(LIST.replace("view list", 'view list {"name":"X"}'));
    expect(withSettings(withSettings(LIST, { name: "X" }), { name: undefined })).toBe(LIST);
  });

  it("writes what would end the comment, or read as a link, as escapes", () => {
    const name = "a --> b --- [[Link]] <!-- \"q\" \\ {x}, ü";
    const nested = [["a"], ["[["]];
    const source = withSettings(LIST, { name, nested });
    const line = source.split("\n")[0]!;
    expect(line.indexOf("-->")).toBe(line.length - 3);
    expect(line.slice(4, -3)).not.toMatch(/--|\[\[/);
    expect(readForm(source)!.settings).toEqual({ name, nested });
    const by = LIST.replace("list", 'list {"name":"a \\u002d\\u002d> b"}');
    expect(readForm(by)!.settings.name).toBe("a --> b");
    expect(withSettings(by, { name: "a --> b" })).toBe(by);
  });
});

describe("making a view", () => {
  it("writes the form other editors show as a list", () => {
    expect(makeForm("list", ["Page one", "projects/trip/pages/plan|Plan"])).toBe("<!-- view list -->\n\n- [[Page one]]\n- [[projects/trip/pages/plan|Plan]]\n\n<!-- /view -->");
    expect(makeForm("gallery", ["A", "a"], { name: "Reading", card_size: undefined })).toBe('<!-- view gallery {"name":"Reading"} -->\n\n- [[A]]\n\n<!-- /view -->');
    expect(makeForm("table", [])).toBe("<!-- view table -->\n\n<!-- /view -->");
    expect(readForm(makeForm("list", ["A"], {}, "\r\n"))?.items).toHaveLength(1);
  });

  it("gives the plain list back", () => {
    expect(plainList(LIST)).toBe("- [[Page one]]\n- [[projects/trip/pages/plan.md|Plan]] words beside it are kept");
    expect(plainList(makeForm("list", []))).toBe("");
  });
});
