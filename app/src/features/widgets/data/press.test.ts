// What a button writes, and that its Undo takes back that and nothing else.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BatchChange, PageBlock, PageBlocks } from "../../../lib/vault/batch-types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { tasksIn } from "../../workspace/tasks";
import { holderOf } from "../../workspace/tree";
import { undoLast } from "../../workspace/undo";
import type { Part } from "../model/types";
import { filledIn, planned, tells, type Deed } from "./deeds";
import { doDeed, listsMeant, once, takenOut } from "./press";

const PATH = "library/home.md";
const HEAD = "---\ntitle: Home\n---\n";
const WIDGET = "button: Again\ndo: untick list";
let vault: MemoryVault;

async function open(body: string, more: Record<string, string> = {}): Promise<void> {
  vault = new MemoryVault({ [PATH]: HEAD + body, ...more });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
}
const body = async (path = PATH) => splitFrontmatter((await vault.read(path)).text).body;
const written = async (text: string) => void (await vault.saveBody(PATH, text, (await vault.read(PATH)).hash));
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

const button = (settings: Record<string, string>): Part => ({ kind: "button", title: "Do it", settings: Object.entries(settings).map(([key, value]) => ({ key, value })), parts: [], path: [] });
const HERE = { place: "page", editable: true, pagePath: PATH } as const;
const plan = (settings: Record<string, string>, host: Parameters<typeof planned>[1] = HERE) => planned(button(settings), host, () => undefined, useWorkspace.getState().notes);
function deed(settings: Record<string, string>): Deed {
  const found = plan(settings);
  if ("why" in found) throw new Error(found.why);
  return found.deed;
}
const press = (settings: Record<string, string>) => doDeed(deed(settings), () => WIDGET);

/** The page's blocks between empty lines, as far as the core's own cutting matters here. */
function blocksOf(text: string): PageBlock[] {
  let heads: { level: number; text: string }[] = [];
  return text
    .split(/\n{2,}/)
    .filter((piece) => piece.trim())
    .map((piece, i) => {
      const own = piece.replace(/\n$/, "");
      const head = /^(#+) (.*)$/.exec(own);
      if (head) heads = [...heads.filter((h) => h.level < head[1]!.length), { level: head[1]!.length, text: head[2]! }];
      const kind = head ? "heading" : own.startsWith("```") ? "code" : /^- /.test(own) ? "list" : "paragraph";
      return { id: `b${i + 1}`, kind, depth: 0, heading_path: heads.map((h) => h.text), text: own, hash: own, level: head?.[1]!.length, todos: kind === "list" ? tasksIn(own) : undefined };
    });
}

/** The desktop app's batch, which refuses a block that says something else by now. */
function withBatch(meanwhile?: () => Promise<void>): BatchChange[] {
  const sent: BatchChange[] = [];
  vi.spyOn(vault, "pageBlocks").mockImplementation(async (path): Promise<PageBlocks> => {
    const blocks = blocksOf(await body(path));
    return { path, title: "Home", hash: "", total: blocks.length, truncated: false, blocks };
  });
  vi.spyOn(vault, "runBatch").mockImplementation(async ([change]) => {
    await meanwhile?.();
    sent.push(change!);
    let text = await body();
    const now = blocksOf(text);
    for (const { block, line, done } of change!.steps as { block: { hash: string }; line: number; done: boolean }[]) {
      const found = now.find((b) => b.hash === block.hash);
      if (!found) throw new Error("Change 1 of 1 (edit_page): Block b2 changed since you read it, so nothing was written.");
      const row = found.text.split("\n")[line]!;
      text = text.replace(row, row.replace(/\[.\]/, done ? "[x]" : "[ ]"));
    }
    await written(text);
    return { changes: 1, results: [], commit: "c1" };
  });
  return sent;
}

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 8, 14, 30) }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a press", () => {
  it("counts once while it is at work, and once when it comes twice", async () => {
    let end = () => {};
    const run = vi.fn(() => new Promise<void>((done) => (end = done)));
    const first = once("a", run);
    vi.setSystemTime(Date.now() + 5000);
    expect(await once("a", run)).toBe(false);
    end();
    expect(await first).toBe(true);
    const quick = vi.fn(async () => {});
    expect(await once("b", quick)).toBe(true);
    expect(await once("b", quick)).toBe(false);
    vi.setSystemTime(Date.now() + 601);
    expect(await once("b", quick)).toBe(true);
    expect(quick).toHaveBeenCalledTimes(2);
  });
});

describe("a to-do", () => {
  const text = "Hello\n\n## Today\n\n- [ ] Milk\n\n## Later\n\nText\n";

  it("goes under its heading, and Undo gives back every byte", async () => {
    await open(text);
    expect(await press({ text: "Call Anna {{date}}", under: "today" })).toBe(true);
    expect(await body()).toBe(text.replace("Milk\n", "Milk\n- [ ] Call Anna 2026-12-08\n"));
    expect(toasts()).toEqual(["Added “Call Anna 2026-12-08”"]);
    await undoLast();
    expect(await body()).toBe(text);
  });

  it("makes the heading when it is not there, and takes it away again", async () => {
    await open(text);
    await press({ text: "Call Anna", under: "Calls" });
    expect(await body()).toBe(`${text}\n## Calls\n\n- [ ] Call Anna\n`);
    await undoLast();
    expect(await body()).toBe(text);
  });

  it("is all that Undo takes, when more was written since", async () => {
    await open(text);
    await press({ text: "Call Anna", under: "Today" });
    await written(`Before\n\n${await body()}After\n`);
    await undoLast();
    expect(await body()).toBe(`Before\n\n${text}After\n`);
  });

  it("stays when it was ticked since", async () => {
    await open(text);
    await press({ text: "Call Anna", under: "Today" });
    const ticked = (await body()).replace("[ ] Call", "[x] Call");
    await written(ticked);
    await undoLast();
    expect(await body()).toBe(ticked);
    expect(toasts().at(-1)).toMatch(/changed since/);
  });

  it("is never taken for another one with the same words", () => {
    const added = { lines: ["- [ ] A"], before: "- [ ] A\n", after: "- [ ] A\n- [ ] A\n" };
    expect(takenOut("- [ ] A\nText\n- [ ] A\n", added)).toBe("- [ ] A\nText\n");
    expect(takenOut("- [ ] A\n", added)).toBeNull();
  });
});

describe("a list", () => {
  const text = `# Every morning\n\n- [x] Water\n- [ ] Read\n\n### Kitchen\n\n- [x] Cups\n\n# Shopping\n\n- [x] Milk\n\n\`\`\`widget\n${WIDGET}\n\`\`\`\n\n- [x] Below\n`;

  it("is unticked under its heading, down to the next one of its level, in one change", async () => {
    await open(text);
    const sent = withBatch();
    expect(await press({ do: "untick list", under: "every morning" })).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.steps).toHaveLength(2);
    expect(await body()).toBe(text.replace("[x] Water", "[ ] Water").replace("[x] Cups", "[ ] Cups"));
    expect(toasts()).toEqual(["Unticked 2 to-dos"]);
  });

  it("is the first one below the widget without a heading", async () => {
    await open(text);
    withBatch();
    await press({ do: "untick list" });
    expect(await body()).toBe(text.replace("[x] Below", "[ ] Below"));
  });

  it("is left alone when the page changed meanwhile", async () => {
    await open(text);
    const other = text.replace("- [x] Water\n", "- [x] New first\n- [x] Water\n");
    withBatch(() => written(other));
    expect(await press({ do: "untick list", under: "Every morning" })).toBe(false);
    expect(await body()).toBe(other);
    expect(toasts()).toEqual(["A page changed while this was being done, so nothing was changed. Try again."]);
  });

  it("is not guessed when the widget is not found", () => {
    expect(listsMeant(blocksOf(text), null, "button: Another")).toMatch(/not clear/);
    expect(listsMeant(blocksOf(text), "Nothing", null)).toMatch(/no heading/);
  });
});

describe("a page and a line in the journal", () => {
  it("makes the page under this one, and Undo puts it in the trash", async () => {
    await open("Hello\n");
    await press({ do: "new page", text: "Plan" });
    const { notes } = useWorkspace.getState();
    const made = notes.find((n) => n.title === "Plan")!;
    // With a page inside it, it is a project (workspace/as-project.ts).
    expect(holderOf(notes, made)).toMatchObject({ title: "Home", kind: "project" });
    await undoLast();
    expect(useWorkspace.getState().notes.some((n) => n.title === "Plan")).toBe(false);
  });

  it("writes the line with its time in today's journal", async () => {
    await open("Hello\n");
    await press({ do: "journal line", text: "Slept well" });
    expect(await body("journal/2026/2026-12-08.md")).toContain("- 14:30 Slept well");
    await undoLast();
    expect(await body("journal/2026/2026-12-08.md")).not.toContain("Slept well");
  });
});

describe("what a button says", () => {
  it("names what it does and where", async () => {
    await open("Hello\n", { "library/plan.md": "---\ntitle: Plan\n---\n" });
    expect(tells(deed({ text: "Call Anna" }))).toBe("Adds the to-do “Call Anna” here");
    expect(tells(deed({ text: "Call Anna", to: "Plan", under: "Today" }))).toBe("Adds the to-do “Call Anna” to “Plan”, under “Today”");
    expect(tells(deed({ do: "untick list" }))).toBe("Unticks every to-do in the first list below");
    expect(plan({ text: "A", to: "Nowhere" })).toEqual({ why: "There is no page called “Nowhere”" });
    expect(plan({ text: "A" }, { ...HERE, editable: false })).toEqual({ why: "This page can only be read" });
    expect(plan({ text: "A" }, { ...HERE, place: "chat", pagePath: null })).toEqual({ why: "Add it to a page first" });
    expect(deed({}).asks).toBe(true);
  });

  it("fills in the day and the widget's values once, on one line", () => {
    const values = new Map<string, string | number>([["amount", 12], ["note", "{amount}\n# x"]]);
    expect(filledIn("{{date}}: {Amount} {note} {other}", (name) => values.get(name), "2026-12-08")).toBe("2026-12-08: 12 {amount} # x {other}");
  });
});
