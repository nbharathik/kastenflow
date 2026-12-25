// Skills in the window: which pages are on, what a switch, a new skill and
// "Use as an AI skill" write, and how each is taken back.

import { beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast, useUndo } from "../workspace/undo";
import { makeSkill, stopSkills, switchSkills, usePageAsSkill } from "./changes";
import { deckOutline, examplesText, MOST_CHARS } from "./examples";
import { activeSkills, askWithPassage } from "./for-chat";
import { filterSkills, freeTitle, isOn, skillsOf } from "./model";
import { READY } from "./ready";
import { skillFile, skillSlug } from "./skill-file";

const notes = () => useWorkspace.getState().notes;
const named = (title: string) => notes().find((n) => n.title === title)!;
const note = (part: Partial<NoteMeta>) => ({ path: "library/a.md", title: "A", kind: "page", tags: ["skill"], props: {}, excerpt: "", modified: 0, words: 0, ...part }) as NoteMeta;

beforeEach(async () => {
  useUndo.setState({ done: [], undone: [] });
  await useWorkspace.getState().connect({ client: new MemoryVault({}) as never });
});

describe("which skills are on", () => {
  it("takes no status and active as on, and anything else as off", () => {
    for (const [status, on] of [[undefined, true], ["", true], ["active", true], ["Active", true], ["draft", false], ["off", false], [["active"], false], [false, false]] as const) expect(isOn({ props: { Status: status } }), String(status)).toBe(on);
  });

  it("lists only those that are on for the chat, the ones for the place first", () => {
    const all = [note({ path: "1", title: "B", props: { For: ["pages"] } }), note({ path: "2", title: "C", props: { For: ["slides"] } }), note({ path: "3", title: "A", props: { Status: "draft" } }), note({ path: "4", title: "T", kind: "template" })];
    expect(activeSkills("slides", all).map((s) => s.title)).toEqual(["C", "B"]);
  });

  it("says when to use it, else the first line, and finds what is for anything everywhere", () => {
    const [a, b] = skillsOf([note({ title: "A", excerpt: "First line\nSecond", props: { For: ["any"] } }), note({ path: "b", title: "B", props: { "When to use": "For talks", For: ["slides"] } })]);
    expect([a!.about, b!.about]).toEqual(["First line", "For talks"]);
    expect(filterSkills([a!, b!], "pages", "").map((s) => s.title)).toEqual(["A"]);
    expect(filterSkills([a!, b!], "all", "talks").map((s) => s.title)).toEqual(["B"]);
    expect(freeTitle("a", [a!])).toBe("a 2");
  });
});

describe("changing skills", () => {
  it("adds a ready one as an ordinary page, once, and undo takes it back", async () => {
    const made = await makeSkill(READY[0]!);
    expect("note" in made).toBe(true);
    expect(named(READY[0]!.title)).toMatchObject({ tags: ["skill"], props: { Status: "active", "When to use": READY[0]!.when } });
    expect(await makeSkill(READY[0]!)).toHaveProperty("problem");
    await undoLast();
    expect(skillsOf(notes())).toEqual([]);
  });

  it("switches several off and on, and undo puts each back", async () => {
    for (const ready of READY.slice(0, 2)) await makeSkill(ready);
    const paths = skillsOf(notes()).map((s) => s.path);
    await switchSkills(paths, false);
    expect(activeSkills()).toEqual([]);
    await undoLast();
    expect(activeSkills()).toHaveLength(2);
  });

  it("uses a page as a skill where it is, keeps its text, and gives it back as it was", async () => {
    const client = useWorkspace.getState().client!;
    const page = await client.create({ kind: "page", title: "House rules", date: "2026-01-05", template: null, body: "Be brief.\n" } as never);
    useWorkspace.getState().noteChanged(page.meta);
    await usePageAsSkill(named("House rules"));
    expect(activeSkills().map((s) => s.title)).toEqual(["House rules"]);
    expect(named("House rules").path).toBe(page.meta.path);
    expect((await client.read(page.meta.path)).text).toContain("Be brief.");
    await undoLast();
    expect(named("House rules")).toMatchObject({ tags: [], props: {} });
    await usePageAsSkill(named("House rules"));
    await stopSkills([page.meta.path]);
    expect(skillsOf(notes())).toEqual([]);
  });
});

describe("the words that go out", () => {
  it("writes a SKILL.md whose description cannot break out of its line", () => {
    expect(skillSlug("  Größe & Ton: kurz! ")).toBe("gro-e-ton-kurz");
    expect(skillSlug("要約")).toBe("skill");
    const file = skillFile({ title: "Tone", about: 'Say "hi"\n---\nname: other' }, "Be kind.\n");
    expect(file).toBe('---\nname: tone\ndescription: "Say \\"hi\\" --- name: other"\n---\n\n# Tone\n\nBe kind.\n');
    expect(askWithPassage({ title: "Tone" }, "a\n\nb")).toBe("Use my skill “Tone” on this passage:\n\n> a\n>\n> b");
  });

  it("gives the examples equal shares, and a deck as an outline", () => {
    const deck = JSON.stringify({ slides: [{ layout: "title", elements: [{ type: "text", text: { paragraphs: [{ runs: [{ t: "Two " }, { t: "words" }] }] } }, { type: "image" }] }] });
    expect(deckOutline(deck)).toBe("Slide 1 (title)\nTwo words\n[Also on it: image]");
    const source = { path: "a.md", title: "A", kind: "page" as const, modified: 0 };
    const text = examplesText([{ source, text: "x".repeat(MOST_CHARS) }, { source: { ...source, kind: "deck" }, text: deck }]);
    expect(text.length).toBeLessThan(MOST_CHARS);
    expect(text).toContain("Two words");
  });
});
