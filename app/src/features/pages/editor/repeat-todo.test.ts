// Ticking a to-do that repeats writes its next one on the page, in one step.

import { undo } from "@milkdown/kit/prose/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 23, 30) }));
afterEach(() => void vi.useRealTimers());

const editor = useTestEditor();

/** Presses the check box of the to-do that holds `text`. */
function tick(text: string): void {
  editor.caret(text);
  const { $from } = editor.view.state.selection;
  const at = $from.before($from.depth - 1);
  editor.view.dispatch(editor.view.state.tr.setNodeAttribute(at, "checked", !editor.doc.nodeAt(at)!.attrs.checked));
}

describe("a to-do that repeats", () => {
  it("leaves the done one and writes the next, and Ctrl+Z takes back both", () => {
    editor.open("- [ ] Water the plants every monday @2026-12-21\n- [ ] Call\n");
    tick("Water");
    expect(editor.save()).toBe("- [x] Water the plants every monday @2026-12-21\n- [ ] Water the plants every monday @2026-12-28\n- [ ] Call\n");
    editor.run(undo);
    expect(editor.save()).toBe("- [ ] Water the plants every monday @2026-12-21\n- [ ] Call\n");
  });

  it("takes the next one back when it is unticked, unless it was changed", () => {
    const page = "- [ ] Pay rent [[2026-12-01]] 09:00 every month on the 1st\n  - [x] Check the sum\n";
    editor.open(page);
    tick("Pay");
    expect(editor.save()).toBe(`${page.replace("[ ]", "[x]")}- [ ] Pay rent [[2027-01-01]] 09:00 every month on the 1st\n  - [ ] Check the sum\n`);
    tick("Pay");
    expect(editor.save()).toBe(page);
    tick("Pay");
    editor.caret("Check the sum", true);
    const at = editor.doc.textContent.lastIndexOf("sum");
    expect(at).toBeGreaterThan(0);
    const { state } = editor.view;
    editor.view.dispatch(state.tr.insertText("!", state.doc.content.size - 4));
    tick("Pay");
    expect(editor.save()).toContain("2027-01-01");
  });

  it("keeps its own day of the month through a short one, and starts no second row", () => {
    vi.setSystemTime(new Date(2027, 0, 31, 9));
    editor.open("- [ ] Rent every month @2026-12-31\n");
    tick("Rent");
    expect(editor.save()).toBe("- [x] Rent every month @2026-12-31\n- [ ] Rent every month on the 31st @2027-02-28\n");
    tick("Rent");
    expect(editor.save()).toBe("- [ ] Rent every month @2026-12-31\n");
    editor.open("- [ ] Rent every month @2026-12-31\n- [x] Rent every month @2027-01-31\n- [ ] Rent every month on the 31st @2027-02-28\n");
    tick("Rent");
    expect(editor.save()).toBe("- [x] Rent every month @2026-12-31\n- [x] Rent every month @2027-01-31\n- [ ] Rent every month on the 31st @2027-02-28\n");
  });

  it("leaves a sentence with 'every' in it alone", () => {
    editor.open("- [ ] every Monday I am tired\n");
    tick("every");
    expect(editor.save()).toBe("- [x] every Monday I am tired\n");
  });
});
