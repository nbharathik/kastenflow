import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { addDays, isDay, localStamp, timeAfter } from "./dates";
import { Directory } from "./directory";
import { extract } from "./extract";
import { splitNote } from "./frontmatter";
import { readNote, type NoteInfo } from "./note";
import { fileKind, isNote, isVisible, kindOf, nameOf, projectOf } from "./paths";
import { readable } from "./readable";
import { groupTasks, Vault } from "./vault";
import { parseYaml } from "./yaml";

const fixture = (path: string) => readFileSync(join(import.meta.dirname, "../../../../fixtures", path), "utf8");
const note = (path: string, front: string, body = ""): NoteInfo => readNote(path, "sha", `---\n${front}\n---\n${body}`).info;

describe("properties at a note's top", () => {
  it("reads what notes write, as text", () => {
    expect(
      parseYaml(
        'title: "A \\"quoted\\": title \\u2014 é"\nplain: it\'s 10:30 # comment\nid: 0123\nempty:\ntags: [a, "b, c", \'d\'\'e\']\nlist:\n- one\n- two: 2\n  three: 3\nnested:\n  status: Todo\n  deep: {a: 1, b: [x, y]}\nurl: https://example.com/a#b\ntext: |\n  line one\n\n    line two\nfolded: >-\n  one\n  two\n',
      ),
    ).toEqual({
      title: 'A "quoted": title \u2014 é',
      plain: "it's 10:30",
      id: "0123",
      empty: null,
      tags: ["a", "b, c", "d'e"],
      list: ["one", { two: "2", three: "3" }],
      nested: { status: "Todo", deep: { a: "1", b: ["x", "y"] } },
      url: "https://example.com/a#b",
      text: "line one\n\n  line two\n",
      folded: "one two",
    });
    const views = parseYaml(fixture("dev-vault/tags/paper.yaml")) as { properties: { key: string }[] };
    expect(views.properties.map((p) => p.key)).toEqual(["status", "venue", "deadline", "coauthors", "repo", "related"]);
  });

  it("lists a note whose properties are broken by its file's name, and keeps its text", () => {
    const { info, body } = readNote("library/odd one.md", "s", "---\ntitle: [never closed\n---\nText");
    expect([info.title, body]).toEqual(["odd one", "Text"]);
    expect(splitNote("---\ntitle: x\nno end").body).toBe("---\ntitle: x\nno end");
    expect(splitNote("\ufeff--- \r\ntitle: x\r\n---\r\nText\r\n")).toEqual({ front: { title: "x" }, body: "Text\r\n" });
    expect(readNote("library/x.md", "s", "---\n__proto__: {polluted: yes}\nprops: {__proto__: a, toString: b}\n---\n").info.props).toMatchObject({ toString: "b" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("a note's text", () => {
  it("finds to-dos with the day and time they are due", () => {
    const { tasks } = extract(splitNote(fixture("roundtrip/34-day-times.md")).body, "Day times");
    expect(tasks.map((t) => [t.done, t.due, t.at])).toEqual([
      [false, "2026-10-07", "14:15"],
      [false, "2026-10-08", "09:05"],
      [true, "2026-10-01", undefined],
      [false, "2026-10-11", undefined],
      [false, "2024-02-29", "08:00"],
      [false, "2026-10-07", undefined],
      [false, "2026-10-07", undefined],
      [false, undefined, undefined],
      [false, undefined, undefined],
      [false, "2026-10-07", undefined],
    ]);
  });

  it("skips code, escaped links, and a first line that says the title again", () => {
    const found = extract("# Trip\n\nSee [[Plan#Costs|the plan]], \\[[not]] and `[[nor this]]`.\n\n```\n[[code]]\n- [ ] no\n```\n- [ ] Buy *milk*\n\n$$\nx\n$$\n| a |", "Trip");
    expect(found).toEqual({
      links: [{ target: "Plan", context: "See the plan, [[not]] and [[nor this]]." }],
      headings: ["Trip"],
      tasks: [{ done: false, text: "Buy milk", line: 8 }],
      excerpt: "See the plan, [[not]] and [[nor this]]. Buy milk",
    });
  });

  it("reads a line as people do", () => {
    expect(readable("> - [x] **Bold** _it_ [link](https://a.b) ![[Page|shown]] <b>tag</b> snake_case $x$ \\*star\\*")).toBe("Bold it link shown tag snake_case x *star*");
  });
});

it("knows days, and keeps moments in the person's own time", () => {
  expect([isDay("2024-02-29"), isDay("2026-02-29"), isDay("2026-13-01"), isDay("26-1-1")]).toEqual([true, false, false, false]);
  expect([timeAfter(" 9:05 x"), timeAfter(" 9:05pm"), timeAfter("9:05"), timeAfter(" 25:00")]).toEqual(["09:05", undefined, undefined, undefined]);
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(localStamp(new Date(2026, 9, 7, 9, 5, 3))).toMatch(/^2026-10-07T09:05:03[+-]\d\d:\d\d$/);
});

it("tells a file by its path, and never shows what is private", () => {
  expect(["journal/2026/2026-01-01.md", "projects/a/journal/2026-01-01.md", "projects/a/_project.md", "projects/a/cards/x.md", "inbox/web/x.md", "library/x.md", "templates/x.md"].map(kindOf)).toEqual(["journal", "journal", "project", "card", "card", "page", "template"]);
  expect([".kasten/trash/x.md", ".git/config", "library/.secret/x.md", "a/node_modules/x.md", "templates/x.md", ".gitignore", "library/a.smart/index.html"].filter(isVisible)).toEqual([]);
  expect([nameOf("projects/a/_project.md"), projectOf("projects/a/_project.md"), projectOf("projects/x.md")]).toEqual(["a", "a", ""]);
  expect(["a.deck", "a.canvas", "tags/x.yaml", "x.yaml", "a.drawio.svg", "a.PDF"].map(fileKind)).toEqual(["deck", "board", "database", "other", "picture", "pdf"]);
});

it("knows a page that draws itself, which only the desktop app can show", () => {
  const path = "projects/research/pages/conference-tracker.md";
  expect(readNote(path, "sha", fixture(`smart/${path}`)).info.smart).toBe(true);
  expect(note("library/a.md", "layout: sections").smart).toBe(false);
});

describe("where a link goes", () => {
  const notes = [
    note("library/plan.md", "id: A\ntitle: Plan"),
    note("projects/one/pages/plan.md", "id: B\ntitle: Plan"),
    note("projects/one/pages/other.md", "title: Other"),
    note("projects/two/pages/x.md", "title: X"),
    note("library/ref.md", "title: Only one"),
  ];
  const directory = new Directory(notes, ["assets/a b.png", "projects/one/talk.deck", "tags/paper.yaml", "library/scan.pdf"]);
  const from = (path: string) => directory.resolver({ path, project: projectOf(path) });

  it("goes by path, then title, then the note in the same project", () => {
    expect(from("library/ref.md").wiki("projects/one/pages/plan", "")).toMatchObject({ path: "projects/one/pages/plan.md" });
    expect(from("projects/one/pages/other.md").wiki("plan", "Costs")).toEqual({ to: "note", path: "projects/one/pages/plan.md", title: "Plan", heading: "Costs" });
    expect(from("projects/two/pages/x.md").wiki("Plan", "")).toMatchObject({ to: "choice", choices: [{ path: "library/plan.md" }, { path: "projects/one/pages/plan.md" }] });
    expect(from("library/plan.md").wiki("Plan", "")).toMatchObject({ path: "projects/one/pages/plan.md" });
    expect(from("library/ref.md").wiki("Gone", "")).toEqual({ to: "nowhere", title: "Gone" });
    expect(from("library/ref.md").wiki("2026-10-07", "")).toMatchObject({ to: "note", path: "journal/2026/2026-10-07.md" });
  });

  it("finds files, pictures and the app's own addresses", () => {
    const ask = from("library/ref.md");
    expect(ask.wiki("talk.deck", "")).toMatchObject({ to: "file", kind: "deck", path: "projects/one/talk.deck" });
    expect(ask.wiki("tags/paper.yaml", "")).toEqual({ to: "tag", tag: "paper" });
    expect(ask.picture("../assets/a%20b.png")).toEqual({ from: "vault", path: "assets/a b.png" });
    expect(ask.picture("../../secret.png")).toEqual({ from: "nowhere" });
    expect(ask.link("plan.md#Costs")).toMatchObject({ path: "library/plan.md", heading: "Costs" });
    expect(ask.link("kasten:note/B#Day%202")).toMatchObject({ path: "projects/one/pages/plan.md", heading: "Day 2" });
    expect(ask.link("kasten:deck/projects/one/talk.deck?slide=s-1")).toMatchObject({ to: "file", kind: "deck" });
    expect(ask.link("kasten:settings/ai")).toMatchObject({ to: "nowhere" });
  });
});

it("knows a page with another ending", () => {
  const directory = new Directory([note("library/plan.md", "title: Mine"), note("library/plan.markdown", "title: Theirs"), note("library/Old.MD", "title: Old")], []);
  expect(["a.md", "a.MD", "a.markdown", "a.mdx"].map(isNote)).toEqual([true, true, true, false]);
  expect(nameOf("library/Old.MD")).toBe("Old");
  expect(directory.note("library/old")?.title).toBe("Old");
  expect(directory.note("library/plan")?.title).toBe("Mine");
});

describe("the lists", () => {
  const vault = new Vault([
    note("projects/a/_project.md", "id: P\ntitle: Alpha"),
    note("projects/a/pages/two.md", "id: T\ntitle: Two"),
    note("projects/a/pages/sub.md", "id: S\ntitle: Sub\nparent: T"),
    note("projects/old/_project.md", "id: O\ntitle: Old\nprops:\n  archived: true"),
    note("projects/old/pages/x.md", "title: Hidden\ntags: [paper]", "- [ ] hidden"),
    note("library/loop1.md", "id: L1\ntitle: Loop 1\nparent: L2"),
    note("library/loop2.md", "id: L2\ntitle: Loop 2\nparent: L1"),
    note("recipes/soup.md", "title: Soup\ntags: [food]"),
    note("inbox/web/w.md", "title: Went for a walk\ntype: card\ncapture: web\njournal: 2026-10-06\ncreated: 2026-10-06T20:00:00+02:00"),
    note("inbox/t.md", "title: Call Sam\ntags: [task]\nprops: {status: Todo, due: 2026-10-05}"),
    note("journal/2026/2026-10-07.md", "title: 2026-10-07", "- [ ] Today [[2026-10-07]] 9:00\n- [ ] Later @2026-11-30\n- [ ] No day\n- [x] Done"),
  ]);

  it("puts every note in one place, sub-pages under their page and archived projects aside", () => {
    expect(vault.projects.map((n) => n.title)).toEqual(["Alpha"]);
    expect(vault.under(vault.projects[0]!).map((n) => n.title)).toEqual(["Two"]);
    expect(vault.under(vault.under(vault.projects[0]!)[0]!).map((n) => n.title)).toEqual(["Sub"]);
    expect(vault.library.map((n) => n.title)).toEqual(["Loop 1", "Loop 2"]);
    expect(vault.folders.map((f) => [f.name, f.count])).toEqual([["recipes", 1]]);
    expect(vault.archived.map((n) => n.title)).toEqual(["Old"]);
    expect(vault.shown.some((n) => n.title === "Hidden")).toBe(false);
    expect(vault.tags.map((t) => t.tag)).toEqual(["food", "task"]);
  });

  it("shows a line captured for a day in the journal, not in the inbox", () => {
    expect(vault.days()).toEqual(["2026-10-07", "2026-10-06"]);
    expect(vault.lines.get("2026-10-06")!.map((n) => n.title)).toEqual(["Went for a walk"]);
    expect(vault.inbox.map((n) => n.title)).toEqual(["Call Sam"]);
  });

  it("groups to-dos by when they are due", () => {
    expect(groupTasks(vault.tasks(false), "2026-10-07").map((g) => [g.name, g.tasks.map((t) => t.text)])).toEqual([
      ["Overdue", ["Call Sam"]],
      ["Today", ["Today 2026-10-07 9:00"]],
      ["Later", ["Later @2026-11-30"]],
      ["No day", ["No day"]],
    ]);
    expect(vault.tasks(true)).toHaveLength(1);
  });
});
