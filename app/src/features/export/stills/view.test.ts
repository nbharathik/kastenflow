import type { Block, Inline } from "@kastenflow/web-viewer/render";
import { describe, expect, it } from "vitest";

import { readableDate } from "../../../lib/dates";
import { propsBlock } from "../../workspace/preview/memory-extras";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { stillOf, type StillContext, type Thing } from "./registry";

const FERRY = readableDate("2026-10-25");

/** The views that were added to the project, as its page keeps them. */
const VIEWS = ['{"name":"Ideas","type":"table","of":"pages","columns":["type"],"sort":[{"key":"title","dir":"asc"}]}', '{"name":"Today","type":"list","of":"pages"}'];

const FILES = {
  "projects/trip/_project.md": `---
id: 01P
type: project
title: Trip
props:${propsBlock({ overview: VIEWS }, "\n")}
---
- [ ] Book the ferry @2026-10-25
- [x] Pick the island
`,
  "projects/trip/pack.md": "---\nid: 01A\ntype: page\ntitle: Pack\ntags: [task]\nprops:\n  status: Doing\n---\nShoes first.\n",
  "projects/trip/route.md": "---\nid: 01B\ntype: page\ntitle: Route\n---\nNorth, then west.\n",
  "projects/other/_project.md": "---\nid: 01O\ntype: project\ntitle: Other\n---\n- [ ] Not of the trip\n",
  "library/elsewhere.md": "---\nid: 01C\ntype: page\ntitle: Elsewhere\ntags: [task]\n---\nNot of the trip.\n",
  "library/start.md": "---\nid: 01H\ntype: page\ntitle: Start\nprops:\n  home: true\n---\nMine.\n",
  "tags/task.yaml": "name: task\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\n",
};

const text = (nodes: readonly Inline[]): string => nodes.map((n) => ("children" in n ? text(n.children) : n.type === "mention" ? n.label : n.type === "break" ? " / " : "text" in n ? n.text : "")).join("");
const said = (block: Block): unknown => {
  if (block.type === "paragraph") return text(block.children);
  if (block.type === "list") return block.items.map((item) => `${item.checked === undefined ? "-" : item.checked ? "[x]" : "[ ]"} ${item.children.map(said).join(" ")}`);
  return block.type === "table" ? [block.head, ...block.rows].map((row) => row.map(text)) : block.type;
};

/** What the view called `name` is in a file made from the page at `from`; `page` is the one the link names. */
async function view(name: string, { page, from = "library/elsewhere.md" }: { page?: string; from?: string } = {}) {
  const client = new MemoryVault({ ...FILES });
  const notes = await client.list();
  const ctx: StillContext = { client, notes, from, theme: "light", today: "2026-10-23" };
  const named = notes.find((n) => n.path === page);
  const thing: Thing = { target: { to: "view", view: name, ...(named ? { page: { path: named.path, title: named.title } } : {}) }, part: "", label: named ? `${named.title} › ${name}` : name, lang: "", text: "" };
  const { title, description, blocks } = await stillOf("view", thing, ctx);
  return { title, description, said: (blocks ?? []).map(said) };
}

const TRIP = "projects/trip/_project.md";
const IN_TRIP = "projects/trip/route.md";
const LIVE = "A part of Home: it is live, and is seen in the app.";

describe("a live view on paper", () => {
  it("is a project's tasks with their ticks: its task pages, and the to-dos with their day and page", async () => {
    expect(await view("tasks", { page: TRIP })).toEqual({
      title: "Trip › Tasks",
      description: "3 tasks of Trip.",
      said: ["In progress (1)", ["[ ] Pack"], "To do (1)", [`[ ] Book the ferry · ${FERRY} · Trip`], "Done (1)", ["[x] Pick the island · Trip"]],
    });
    expect((await view("Tasks", { page: "projects/other/_project.md" })).said).toEqual(["To do (1)", ["[ ] Not of the trip · Other"]]);
  });

  it("is a project's board with its columns, and the to-dos that stand under them", async () => {
    const { title, description, said } = await view("Board", { from: IN_TRIP });
    expect([title, description]).toEqual(["Board", "A board of the 1 task of Trip."]);
    expect(said.slice(0, 2)).toEqual(["Todo (0)", "No cards"]);
    expect(said).toContainEqual(["- Pack / Shoes first."]);
    expect(said.slice(-2)).toEqual(["To-dos in pages (2)", [`[ ] Book the ferry · ${FERRY} · Trip`, "[x] Pick the island · Trip"]]);
  });

  it("is a view that was added to the project, with its own columns and order", async () => {
    const { title, said } = await view("ideas", { page: IN_TRIP });
    expect(title).toBe("Trip › Ideas");
    expect(said).toEqual([[["Title", "Type"], ["Pack", "Page"], ["Route", "Page"]]]);
  });

  it("is the name of a part of Home, which tells of the moment one looks at it", async () => {
    expect(await view("to-dos")).toEqual({ title: "To-dos", description: LIVE, said: [LIVE] });
  });

  it("means what it means in the app where a project and Home have one of the same name", async () => {
    expect((await view("Today", { from: IN_TRIP })).title).toBe("Today");
    expect((await view("Today", { from: IN_TRIP })).description).toBe("A list of the 2 pages of Trip.");
    expect((await view("Today", { from: "projects/other/_project.md" })).description).toBe(LIVE);
    expect((await view("Today", { page: TRIP, from: "library/start.md" })).title).toBe("Trip › Today");
    expect((await view("Recent", { page: TRIP })).description).toBe("There is no view called “Trip › Recent”.");
  });

  it("says so where there is none of that name", async () => {
    expect(await view("Nothing", { page: TRIP })).toEqual({ title: "Trip › Nothing", description: "There is no view called “Trip › Nothing”.", said: [] });
    expect((await view("Board")).description).toBe("There is no view called “Board”.");
  });
});
