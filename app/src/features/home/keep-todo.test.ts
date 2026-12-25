// A to-do written from Home's line: where it goes, and that Undo takes out
// that line and nothing that was written meanwhile.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import { readTodoLine } from "../../lib/todo-line";
import { journalPath } from "../journal/feed";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { redoLast, undoLast } from "../workspace/undo";
import { keepTodo, withoutTodo } from "./keep-todo";

const path = journalPath(dayFrom(0));
const said = () => useWorkspace.getState().toasts.at(-1);

async function open(day = "Slept well.\n") {
  const vault = new MemoryVault({ [path]: `---\ntitle: "${dayFrom(0)}"\ntype: journal\nmood: fine\n---\n${day}` });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  return { vault, text: async () => (await vault.read(path)).text.replace(/^updated:.*\n/m, "") };
}

beforeEach(() => localStorage.clear());

describe("a to-do from Home", () => {
  it("goes into today's journal with its day, and comes out with Undo", async () => {
    const { text } = await open();
    const before = await text();
    expect(await keepTodo(readTodoLine("Call Anna tomorrow 3pm"))).toBe(true);
    expect(await text()).toContain(`## To-dos\n\n- [ ] Call Anna @${dayFrom(1)} 15:00\n`);
    expect(said()?.text).toBe("Added “Call Anna” to today's journal, for tomorrow");
    await undoLast();
    expect(await text()).toBe(before);
    await redoLast();
    expect(await text()).toContain(`- [ ] Call Anna @${dayFrom(1)} 15:00\n`);
  });

  it("leaves what was written meanwhile, and the to-dos that were there", async () => {
    const { vault, text } = await open("## To-dos\n\n- [ ] First\n");
    await keepTodo(readTodoLine("Second"));
    const now = await vault.read(path);
    await vault.saveBody(path, `Written meanwhile.\n\n${now.text.split("---\n").at(-1)!}`, now.hash);
    await undoLast();
    expect(await text()).toContain("Written meanwhile.\n\n## To-dos\n\n- [ ] First\n");
    expect(await text()).not.toContain("Second");
  });

  it("is left alone by Undo once it was changed", async () => {
    const { vault, text } = await open();
    await keepTodo(readTodoLine("Second"));
    const now = await vault.read(path);
    await vault.saveBody(path, now.text.split("---\n").at(-1)!.replace("Second", "Second thoughts"), now.hash);
    await undoLast();
    expect(await text()).toContain("- [ ] Second thoughts\n");
    expect(said()?.text).toContain("Not undone");
  });

  it("is not said to be written when it was not", async () => {
    const { vault } = await open();
    vi.spyOn(vault, "append").mockRejectedValueOnce(new Error("The disk is full"));
    expect(await keepTodo(readTodoLine("Second"))).toBe(false);
    expect(said()?.text).toBe("The disk is full");
  });
});

describe("taking the line out", () => {
  it("keeps every other line as it is, and refuses one with something under it", () => {
    expect(withoutTodo("a\r\n- [ ] x\r\nb\r\n", "x", false)).toBe("a\r\nb\r\n");
    expect(withoutTodo("- [ ] x\n  more\n", "x", false)).toBeNull();
    expect(withoutTodo("- [x] x\n", "x", false)).toBeNull();
    expect(withoutTodo("## To-dos\n\n- [ ] x\n\n## Notes\n", "x", true)).toBe("## To-dos\n\n\n## Notes\n");
  });
});
