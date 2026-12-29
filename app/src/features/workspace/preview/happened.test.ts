// The preview's look back over some days follows the core's rules: what
// ended as it began is out, a tick has its own day and writer, and a vault
// without versions still tells its pages by the days they name.

import { describe, expect, it } from "vitest";

import { dateOf } from "../../../lib/dates";
import { liveAWeek, SetClock } from "./demo-week";
import { MemoryVault } from "./memory-vault";

const TODAY = "2026-09-24";
/** A moment on the window's own clock. */
const at = (day: string, hour = 10) => dateOf(day).getTime() + hour * 3_600_000;
const AGENT = { session: "s1", client: "claude-code" };
const page = (title: string, body: string, extra = "", day = "2026-08-01") => `---\ntitle: ${title}\ncreated: ${day}\nupdated: ${day}\n${extra}---\n${body}`;
const PROJECT = "projects/kiln/_project.md";

function vault(files: Record<string, string> = {}) {
  const clock = { now: at(TODAY) };
  const v = new MemoryVault(files, undefined, () => clock.now);
  const edit = async (path: string, change: (body: string) => string) => {
    const note = await v.read(path);
    return v.saveBody(path, change(note.text.replace(/^---[\s\S]*?\n---\n/, "")), note.hash);
  };
  /** Gives what the last write kept to an agent, as a chat's own writes have it. */
  const byAgent = (path: string) => Object.assign((v as unknown as { data: { versions: Record<string, object[]> } }).data.versions[path]!.at(-1)!, AGENT);
  return { v, clock, edit, byAgent };
}
const paths = (rows: { path: string }[]) => rows.map((r) => r.path);

describe("what happened in the preview", () => {
  it("tells new pages from changed ones, with their project and writer", async () => {
    const { v, clock, edit } = vault({ "library/old.md": page("Old", "One.\n"), [PROJECT]: page("Kiln", "Clay.\n", "type: project\n") });
    await v.create({ kind: "page", title: "New", date: TODAY, project: "kiln", body: "Fresh." });
    clock.now += 1;
    await edit("library/old.md", (b) => `${b}Two.\n`);
    clock.now += 1;
    await v.agentCreate(AGENT, { kind: "page", title: "By agent", date: TODAY }, "Found.");
    const got = await v.happened({ since: "day" });
    expect(got).toMatchObject({ from: TODAY, to: TODAY, project: null, history: true });
    expect(got.written.map((p) => [p.title, p.by, p.project])).toEqual([["By agent", "agent", null], ["New", "you", "kiln"]]);
    expect(got.changed).toMatchObject([{ path: "library/old.md", by: "you", what: "text", day: TODAY, words: 2 }]);
    expect(got.agents).toMatchObject([{ client: "claude-code", paths: [got.written[0]!.path], done: 0 }]);
    expect(got.projects).toMatchObject([{ folder: "kiln", title: "Kiln", written: 1, changed: 0, done: 0 }]);
    // One project alone.
    const kiln = await v.happened({ since: "week", project: "kiln" });
    expect([kiln.written.length, kiln.changed.length]).toEqual([1, 0]);
    await expect(v.happened({ since: "week", project: "nowhere" })).rejects.toThrow("No project called nowhere");
  });

  it("leaves out templates and a page that ends as it began", async () => {
    const { v, clock, edit } = vault({ "library/a.md": page("A", "One.\n"), "templates/x.md": page("X", "T.\n") });
    await edit("library/a.md", () => "Two.\n");
    clock.now += 60_000;
    await edit("library/a.md", () => "One.\n");
    await edit("templates/x.md", () => "Other.\n");
    const got = await v.happened({ since: "day" });
    expect([got.written, got.changed]).toEqual([[], []]);
  });

  it("puts days of the journal in a list of their own, and leaves blank ones out", async () => {
    const { v } = vault();
    await v.journalAppend(TODAY, "Glazed the bowls.");
    await v.journal("2026-09-25");
    const got = await v.happened({ since: "day" });
    expect(paths(got.journal)).toEqual([`journal/2026/${TODAY}.md`]);
    expect([got.written, got.changed]).toEqual([[], []]);
  });

  it("does not count a page whose link followed a rename", async () => {
    const { v } = vault({ "library/crane.md": page("Crane", "Tall.\n"), "library/links.md": page("Links", "See [[Crane]].\n") });
    await v.rename("library/crane.md", "Big crane");
    expect((await v.read("library/links.md")).text).toContain("[[Big crane]]");
    expect((await v.happened({ since: "day" })).changed).toMatchObject([{ title: "Big crane", what: "moved" }]);
  });

  it("gives a tick the day and the writer of its own version", async () => {
    const { v, clock, edit, byAgent } = vault({ "library/a.md": page("A", "- [ ] Mix **glaze**\n- [ ] Fire\n- [x] Buy clay\n- [ ] Sweep\n") });
    clock.now = at("2026-09-21");
    await edit("library/a.md", (b) => b.replace("[ ] Mix", "[x] Mix").replace("[ ] Sweep", "[x] Sweep"));
    clock.now = at("2026-09-22");
    await edit("library/a.md", (b) => b.replace("[ ] Fire", "[x] Fire").replace("[x] Buy", "[ ] Buy"));
    byAgent("library/a.md");
    clock.now = at("2026-09-23");
    await edit("library/a.md", (b) => b.replace("[x] Sweep", "[ ] Sweep").replace("[ ] Buy", "[x] Buy").replace("[x] Fire", "[x] Fire the kiln"));
    clock.now = at(TODAY);
    const week = await v.happened({ since: "week" });
    // Sweep was unticked again, Buy clay was done to begin with, and Fire only got more words.
    expect(week.done.map((d) => [d.text, d.day, d.agent])).toEqual([["Fire", "2026-09-22", "claude-code"], ["Mix glaze", "2026-09-21", null]]);
    expect(week.changed).toMatchObject([{ by: "both", agents: ["claude-code"], day: "2026-09-23" }]);
    expect(week.agents).toEqual([{ client: "claude-code", paths: ["library/a.md"], done: 1 }]);
    // That day alone, Buy clay was open in the morning and done at night.
    expect((await v.happened({ since: "2026-09-23", to: "2026-09-23" })).done.map((d) => d.text)).toEqual(["Buy clay"]);
  });

  it("counts a task page marked Done", async () => {
    const { v } = vault({ "library/t.md": page("Order bricks", "", "tags: [task]\nprops:\n  status: Todo\n") });
    await v.updateProps("library/t.md", { status: "Done" });
    expect((await v.happened({ since: "day" })).done).toMatchObject([{ text: "Order bricks", task: true, agent: null, day: TODAY }]);
  });

  it("says what a project's page says now, and looks back to its last review", async () => {
    const { v, clock } = vault({ [PROJECT]: page("Kiln", "Clay.\n", "type: project\nprops:\n  status: Active\n  last_review: 2026-09-10\n") });
    clock.now = at("2026-09-12");
    await v.setProjectState(PROJECT, { status: "Paused" });
    clock.now = at(TODAY);
    const got = await v.happened({ since: "review", project: "kiln" });
    expect([got.from, got.to]).toEqual(["2026-09-10", TODAY]);
    expect(got.projects).toMatchObject([{ folder: "kiln", moves: ["Status: Active to Paused"], changed: 0 }]);
    expect(got.changed).toEqual([]);
    expect((await v.happened({ since: "review" })).from).toBe("2026-09-18");
  });

  it("takes an undone session out again", async () => {
    const { v, clock } = vault();
    await v.agentCreate(AGENT, { kind: "page", title: "Gone", date: TODAY }, "x");
    clock.now += 1;
    await v.undoSession("s1");
    const got = await v.happened({ since: "day" });
    expect([got.written, got.agents, got.trashed]).toEqual([[], [], 1]);
  });

  it("brings up pages begun and left", async () => {
    const few = "Only a few words.\n";
    const { v } = vault({
      "library/left.md": page("Left", few, "", "2026-09-10"),
      "library/today.md": page("Today", few, "", TODAY),
      "library/tagged.md": page("Tagged", few, "tags: [idea]\n", "2026-09-10"),
      "library/ancient.md": page("Ancient", few, "", "2026-07-01"),
      "library/parent.md": page("Parent", few, "id: P1\n", "2026-09-10"),
      "library/child.md": page("Child", "word ".repeat(13), "parent: P1\n", "2026-09-10"),
    });
    expect(paths((await v.happened({ since: "day" })).begun)).toEqual(["library/left.md"]);
  });

  it("goes by the days the files name where no versions are kept", async () => {
    const { v } = vault({ "library/new.md": page("New", "- [x] Done\n", "", "2026-09-20"), "library/old.md": page("Old", "x\n").replace("updated: 2026-08-01", "updated: 2026-09-21"), "library/before.md": page("Before", "x\n") });
    const got = await v.happened({ since: "week" });
    expect(got).toMatchObject({ history: false, done: [], agents: [] });
    expect([paths(got.written), paths(got.changed)]).toEqual([["library/new.md"], ["library/old.md"]]);
  });

  it("refuses what is no day, and days the wrong way round", async () => {
    const { v } = vault();
    await expect(v.happened({ since: "yesterday" })).rejects.toThrow("Not a day");
    await expect(v.happened({ since: TODAY, to: "2026-09-01" })).rejects.toThrow("is after");
  });

  it("has a week to show in the samples", async () => {
    const clock = new SetClock();
    const v = new MemoryVault({ "projects/note-taking-study/_project.md": page("Study", "- [ ] Write the method section\n", "type: project\n") }, undefined, clock.now);
    await liveAWeek(v, clock);
    const got = await v.happened({ since: "week" });
    expect([got.written.length, got.done.length, got.agents.length, got.begun.length]).toEqual([2, 2, 1, 1]);
    expect(got.projects[0]).toMatchObject({ moves: ["Health: On track"] });
  });
});
