import { describe, expect, it } from "vitest";

import { atPrompt, saidTitle } from "./title";

describe("what a program says it is at", () => {
  it("is read without its spinner", () => {
    expect(saidTitle("✳ Tidy the reading notes", "Claude Code")).toBe("Tidy the reading notes");
    expect(saidTitle("⠂ Tidy the reading notes", "Claude Code")).toBe("Tidy the reading notes");
  });

  it("is nothing where it only says the name again", () => {
    expect(saidTitle("✳ Claude Code", "Claude Code")).toBeNull();
    expect(saidTitle("Windows PowerShell", "Shell")).toBeNull();
    expect(saidTitle("C:\\WINDOWS\\system32\\cmd.exe", "Shell")).toBeNull();
    expect(saidTitle("  ", "Shell")).toBeNull();
  });

  it("names what runs in a shell, not the shell's file", () => {
    expect(saidTitle("C:\\WINDOWS\\system32\\cmd.exe - npm run dev", "Shell")).toBe("npm run dev");
    expect(saidTitle("~/notes", "Shell")).toBe("~/notes");
  });

  it("holds no control characters and stays short", () => {
    expect(saidTitle("a\u0007b\u202ec", "Shell")).toBe("a b c");
    expect(saidTitle("word ".repeat(40), "Shell")!.length).toBeLessThanOrEqual(80);
  });
});

describe("a shell at its prompt", () => {
  it.each(["PS C:\\Users\\me\\Notes> ", "C:\\Users\\me>", "(base) PS C:\\Users\\me> ", "❯ ", "me@home:~$ ", "PS C:\\Users\\me> npm run"])("waits at %j", (line) => {
    expect(atPrompt(line)).toBe(true);
  });
  it.each(["", "Epoch 3 of 10: 41%|####    ", "Downloading model.bin", "  ready in 300 ms"])("does not at %j", (line) => {
    expect(atPrompt(line)).toBe(false);
  });
});
