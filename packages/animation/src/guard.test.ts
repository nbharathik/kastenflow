// The guard goes into every kind of loop and function, changes nothing else a program does, and leaves its lines where they are.

import { describe, expect, it } from "vitest";

import { guardCode, withoutAwait } from "./guard";

/** Runs guarded code with a guard that ends a loop after a number of rounds, and says what the code returned and which lines called. */
function run(code: string, rounds = 1000): { value: unknown; lines: number[]; ended: number | null } {
  const lines: number[] = [];
  let left = rounds;
  const guard = (line: number) => {
    if (!lines.includes(line)) lines.push(line);
    if (left-- <= 0) throw Object.assign(new Error("ended"), { line });
  };
  try {
    return { value: new Function("__loop", guardCode(code).code)(guard), lines, ended: null };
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
    expect(guardCode(code).code.split("\n")).toHaveLength(8);
  });

  it("reads a loop in words, a pattern or a template as what it is", () => {
    const code = 'const a = "for (;;) {}"; const b = /while (1)/; const c = `${(() => { let s = ""; for (const x of "ab") s += x; return s; })()} while`; return a + b.source + c;';
    expect(guardCode(code).loops).toBe(1);
    expect(run(code).value).toBe("for (;;) {}while (1)ab while");
  });

  it("leaves code that cannot be read as it was, for the frame to tell the fault", () => {
    const code = "for (let i = 0; i < 3 i++) {";
    expect(guardCode(code)).toMatchObject({ code, loops: 0, calls: 0, unread: 1 });
  });
});

describe("writing the parser stumbles over", () => {
  it("is guarded and runs all the same: a swap in a list, a usual value in the brackets of a function", () => {
    const code = [
      "const a = [3, 1, 2];",
      "const swap = (i, j) => { [a[i], a[j]] = [a[j], a[i]]; };",
      "for (let i = 0; i < 2; i++) for (let j = 0; j < 2 - i; j++) if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];",
      "function f({ x = 1, y = 2 } = {}, [z = 3] = []) { return x + y + z; }",
      "const g = ({ size = 4 }) => size, h = ({ f = () => { let n = 0; while (n < 5) n++; return n; } }) => f();",
      "const { p = 6, q: { r = 7 } = {} } = {}; const o = {}; ({ x: o.x, y: o.y = 9 } = { x: 8 });",
      "for (const { v = 1 } of [{}, { v: 2 }]) o.x += v;",
      "swap(0, 2);",
      "const k = ({ s = 1, t } = {}, u = 2) => s + u, m = ([c = 5] = []) => { return c; };",
      "return [a, f(), f({ x: 5 }), g({}), h({}), p, r, o.x, o.y, k(), m()].join();",
    ].join("\n");
    const { value, lines } = run(code);
    expect(value).toBe("3,2,1,6,10,4,5,6,7,11,9,3,5");
    expect(lines.sort()).toEqual([2, 3, 4, 5, 7, 9]);
    expect(guardCode(code).unread).toBeNull();
    for (const line of ["const a = []; [a[0], a[1]] = [1, 2]; while (true) {}", "const { a = 1 } = {}; for (;;) {}", "const f = ({ n = 1 }) => f({ n }); f({});"]) expect(run(line).ended, line).toBe(1);
  });

  it("has no guard where a loop was lost in it, and then says so", () => {
    expect(guardCode("const o = { x: [0] };\nfor ([o.x] of [1]) { while (true) {} }").unread).toBe(2);
  });
});

describe("the guard in functions", () => {
  it("is in every kind of function, and the code does what it did", () => {
    const code = [
      "function add(a, b) { return a + b; }",
      "const twice = (n) => n * 2, pair = (a) => ({ a }), curried = (a) => (b) => a + b;",
      "const made = function (n) { return n; };",
      "class Box { #n = 1; constructor(n) { this.#n = n; } get n() { return this.#n; } more() { return this.#n + 1; } static of = (n) => new Box(n) }",
      "const o = { half(n) { return n / 2; }, set v(x) { this.w = x; } }; o.v = 3;",
      "function* count() { yield 1; yield 2; }",
      "for (const x of [1, 2]) [x].map((y) => y)",
      "return [add(1, 2), twice(4), pair(1).a, curried(1)(2), made(5), new Box(6).n, Box.of(7).more(), o.half(8), o.w, [...count()].length, ((a, b) => a).length].join();",
    ].join("\n");
    const { value, lines } = run(code);
    expect(value).toBe("3,8,1,3,5,6,8,4,3,2,2");
    expect(lines.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("ends a function that calls itself, a very long list and names the line", () => {
    expect(run("const f = (n) =>\n n < 2 ? n : f(n - 1) + f(n - 2);\nf(60);").ended).toBe(1);
    expect(run("\nArray.from({ length: 1e9 }, (_, i) => i);").ended).toBe(2);
    expect(run("\n\nconst deep = () => { try { deep(); } catch { deep(); } };\ndeep();", 100).ended).toBe(3);
  });

  it("finds the column of the program itself again", () => {
    const code = "const f = (n) => n + (() => boom)();\nf(1);";
    const guarded = guardCode(code);
    const at = guarded.code.indexOf("boom");
    expect(guarded.column(1, at + 1)).toBe(code.indexOf("boom") + 1);
    expect(guarded.column(2, 1)).toBe(1);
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
