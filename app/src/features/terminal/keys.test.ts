import { describe, expect, it } from "vitest";

import { keyFor, pasteAsks, type KeyNow } from "./keys";
import { targetsIn } from "./links";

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

it("asks before several lines go into a shell that runs each", () => {
  expect(pasteAsks("ls\nrm x", false)).toBe(true);
  expect(pasteAsks("ls\n", false)).toBe(false);
  expect(pasteAsks("ls\nrm x", true)).toBe(false);
});

it("finds web pages and the vault's own pages in a line", () => {
  const known = (path: string) => path === "library/x.md";
  expect(targetsIn("see (https://example.com/a_(b)). and library/x.md, library/y.md", known)).toEqual([
    { start: 5, text: "https://example.com/a_(b)", url: "https://example.com/a_(b)" },
    { start: 37, text: "library/x.md", path: "library/x.md" },
  ]);
  expect(targetsIn("file:///etc/passwd javascript:alert(1) https://example.com/library/x.md", known)).toHaveLength(1);
  expect(targetsIn("read a/Old.MD and b/older.markdown", () => true).map((t) => t.path)).toEqual(["a/Old.MD", "b/older.markdown"]);
});
