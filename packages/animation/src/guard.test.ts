// The guard goes into every kind of loop, changes nothing else a program does, and leaves its lines where they are.

import { describe, expect, it } from "vitest";

import { guardLoops, withoutAwait } from "./guard";

/** Runs guarded code with a guard that ends a loop after a number of rounds, and says what the code returned and which lines called. */
function run(code: string, rounds = 1000): { value: unknown; lines: number[]; ended: number | null } {
  const lines: number[] = [];
  let left = rounds;
  const guard = (line: number) => {
    if (!lines.includes(line)) lines.push(line);
    if (left-- <= 0) throw Object.assign(new Error("ended"), { line });
  };
  try {
    return { value: new Function("__loop", guardLoops(code).code)(guard), lines, ended: null };
  } catch (error) {
    return { value: undefined, lines, ended: (error as { line?: number }).line ?? -1 };
  }
}

describe("the guard in loops", () => {
  it("is in every kind of loop, and the code does what it did", () => {
    const code = [
      "let n = 0;",
      "for (let i = 0; i < 3; i++) n++;",
      "for (const x of [1, 2]) { n += x; }",
      "for (const k in { a: 1 }) n += k.length;",
      "while (n < 10) n++;",
      "do n++; while (n < 12);",
      "do { n++ } while (n < 14)",
      "return n;",
    ].join("\n");
    expect(run(code)).toEqual({ value: 14, lines: [2, 3, 4, 5, 6, 7], ended: null });
  });

  it("ends loops without an end and names the line", () => {
    for (const [code, line] of [
      ["\nwhile (true);", 2],
      ["\n\nfor (;;) {}", 3],
      ["do {} while (true)", 1],
      ["const f = () => { let i = 0;\n while (1) i++; };\nf();", 2],
      ["for (;;) try { for (;;) {} } catch (e) {}", 1],
    ] as const) expect(run(code).ended, code).toBe(line);
  });

  it("keeps labels, nested one-line bodies, comments and an if with an else", () => {
    const code = [
      "let n = 0;",
      "outer: for (let i = 0; i < 5; i++)",
      "  for (let j = 0; j < 5; j++)",
      "    if (j === 2) continue outer; else n++;",
      "for (let i = 0; i < 2; i++) // one more",
      "  n++;",
      "if (n) for (const x of [1]) n += x; else n = 0;",
      "return n;",
    ].join("\n");
    expect(run(code).value).toBe(13);
    expect(guardLoops(code).code.split("\n")).toHaveLength(8);
  });

  it("reads a loop in words, a pattern or a template as what it is", () => {
    const code = 'const a = "for (;;) {}"; const b = /while (1)/; const c = `${(() => { let s = ""; for (const x of "ab") s += x; return s; })()} while`; return a + b.source + c;';
    expect(guardLoops(code).loops).toBe(1);
    expect(run(code).value).toBe("for (;;) {}while (1)ab while");
  });

  it("leaves code that cannot be read as it was, for the frame to tell the fault", () => {
    const code = "for (let i = 0; i < 3 i++) {";
    expect(guardLoops(code)).toEqual({ code, loops: 0 });
  });
});

describe("await in a story", () => {
  it("is taken out at the top and kept in a function that is async", () => {
    const { code, line } = withoutAwait("play(a);\nawait play(b);\nconst f = async () => { await x; };");
    expect(code).toBe("play(a);\n      play(b);\nconst f = async () => { await x; };");
    expect(line).toBe(2);
    expect(withoutAwait("const awaited = 1;").line).toBeNull();
  });
});
