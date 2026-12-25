import { describe, expect, it } from "vitest";

import { keyFor, pasteable, pasteAsks, type KeyNow } from "./keys";
import { shortLineAt, targetsIn } from "./links";

const NOW: KeyNow = { mac: false, picked: false, agent: false };

function press(keys: string, now: Partial<KeyNow> = {}) {
  const parts = keys.split("+");
  const key = parts.pop()!;
  const held = (name: string) => parts.includes(name);
  return keyFor({ key, code: "", ctrlKey: held("Ctrl"), shiftKey: held("Shift"), altKey: held("Alt"), metaKey: held("Cmd") }, { ...NOW, ...now });
}

describe("keys in a terminal", () => {
  it("are the program's, those of the window too", () => {
    for (const keys of ["a", "Enter", "Tab", "Escape", "Ctrl+w", "Ctrl+k", "Ctrl+r", "Ctrl+p", "Alt+b", "F5"]) expect(press(keys)).toBe("program");
  });

  it("are the window's again when nothing runs any more", () => {
    for (const keys of ["Ctrl+k", "Ctrl+w", "Alt+ArrowLeft"]) expect(press(keys, { ended: true })).toBe("window");
    expect(press("Enter", { ended: true })).toBe("program");
    expect(press("Ctrl+c", { ended: true, picked: true })).toBe("copy");
  });

  it("copy what is picked and else stop what runs", () => {
    expect(press("Ctrl+c")).toBe("program");
    expect(press("Ctrl+c", { picked: true })).toBe("copy");
    expect(press("Ctrl+Shift+C")).toBe("copy");
    expect(press("Ctrl+c", { mac: true, picked: true })).toBe("program");
    expect(press("Cmd+c", { mac: true })).toBe("copy");
  });

  it("lead out: F6, the next tab, the palette and the terminal's own key", () => {
    for (const keys of ["F6", "Shift+F6", "Ctrl+Tab", "Ctrl+`"]) expect(press(keys)).toBe("window");
    expect(press("Ctrl+Shift+P")).toBe("palette");
  });

  it("write a new line for an agent with Shift+Enter", () => {
    expect(press("Shift+Enter", { agent: true })).toBe("newline");
    expect(press("Shift+Enter")).toBe("program");
  });
});

it("asks before a line goes into a shell that runs it as it comes, one line too", () => {
  expect(pasteAsks("ls\nrm x", false)).toBe(true);
  expect(pasteAsks("ls\n", false)).toBe(true);
  expect(pasteAsks("ls", false)).toBe(false);
  expect(pasteAsks("ls\nrm x", true)).toBe(false);
});

it("pastes no control characters, so that a paste cannot end itself early", () => {
  expect(pasteable("ls\u001b[201~\rrm x\n\tend\u0003\u009b201~é")).toBe("ls[201~\rrm x\n\tend201~é");
});

it("reads one very long line without holding up the window", () => {
  const from = performance.now();
  for (const line of ["a".repeat(200_000), "a/".repeat(100_000), ".".repeat(200_000), "https://".repeat(25_000)]) targetsIn(line, () => true);
  expect(performance.now() - from).toBeLessThan(1500);
});

it("joins a long line only so far", () => {
  const row = { isWrapped: true, length: 100, getCell: () => undefined, translateToString: () => "a".repeat(100) };
  let read = 0;
  const rows = { length: 2000, getLine: (y: number) => (read++, y < 2000 ? { ...row, isWrapped: y > 0 } : undefined) };
  expect(shortLineAt(rows, 1000, 100)).toBeNull();
  expect(shortLineAt(rows, 0, 100)).toBeNull();
  expect(read).toBeLessThan(300);
  expect(shortLineAt({ length: 1, getLine: (y) => (y === 0 ? { ...row, isWrapped: false } : undefined) }, 0, 100)?.line.text).toHaveLength(100);
});

it("finds web pages and the vault's own pages in a line", () => {
  const known = (path: string) => path === "library/x.md";
  expect(targetsIn("see (https://example.com/a_(b)). and library/x.md, library/y.md", known)).toEqual([
    { start: 5, text: "https://example.com/a_(b)", url: "https://example.com/a_(b)" },
    { start: 37, text: "library/x.md", path: "library/x.md" },
  ]);
  expect(targetsIn("file:///etc/passwd javascript:alert(1) https://example.com/library/x.md", known)).toHaveLength(1);
  expect(targetsIn("in /library/x.md, ./library/x.md", known).map((t) => t.path)).toEqual(["library/x.md", "library/x.md"]);
  expect(targetsIn("read a/Old.MD and b/older.markdown", () => true).map((t) => t.path)).toEqual(["a/Old.MD", "b/older.markdown"]);
});
