// A sum's text as a tree. Written by hand, so that nothing in a widget is ever run as code.

export type Expr =
  | { is: "value"; value: number | string | boolean }
  | { is: "name"; name: string }
  | { is: "column"; table: string; column: string }
  | { is: "minus"; of: Expr }
  | { is: "op"; op: string; left: Expr; right: Expr }
  | { is: "call"; name: string; args: Expr[] };

/** Why a sum has no value. `empty`: only because something in it is still empty, which `if_empty` helps with. */
export class Stop extends Error {
  constructor(
    readonly problem: string,
    readonly empty = false,
  ) {
    super(problem);
  }
}

/** The functions and how many values each takes. */
export const FUNCTIONS: Readonly<Record<string, readonly [least: number, most: number]>> = {
  min: [1, Infinity],
  max: [1, Infinity],
  sum: [1, Infinity],
  average: [1, Infinity],
  count: [1, Infinity],
  round: [1, 2],
  floor: [1, 1],
  ceil: [1, 1],
  abs: [1, 1],
  sqrt: [1, 1],
  if: [3, 3],
  if_empty: [2, 2],
  days_until: [1, 1],
  days_since: [1, 1],
  payment: [3, 3],
};

const MOST_LETTERS = 1000;
const DEEPEST = 32;

type Token = { is: "number"; value: number } | { is: "text" | "name" | "sign" | "end"; value: string };

const END: Token = { is: "end", value: "" };
const SPACE = /\s+/y;
const NAME = /[\p{Alphabetic}\p{N}_]+/uy;
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iy;
const TEXT = /"([^"]*)"|'([^']*)'|“([^”]*)”/y;
const SIGN = /!=|<=|>=|[-+*/%^()=<>,.]/y;

function tokensOf(text: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (match) at = pattern.lastIndex;
    return match;
  };
  while (at < text.length) {
    if (take(SPACE)) continue;
    // A name may begin with a digit, as “2026 goal” does; digits alone are a number.
    const start = at;
    const name = take(NAME)?.[0];
    if (name && !/^\d+(?:e\d*)?$/i.test(name)) {
      tokens.push({ is: "name", value: name.toLowerCase() });
      continue;
    }
    at = start;
    const number = take(NUMBER)?.[0];
    if (number) {
      if (/[.\p{Alphabetic}\p{N}_]/u.test(text[at] ?? "")) throw new Stop(`“${number}${text[at]}” is not a number`);
      tokens.push({ is: "number", value: Number(number) });
      continue;
    }
    const quoted = take(TEXT);
    if (quoted) {
      tokens.push({ is: "text", value: quoted[1] ?? quoted[2] ?? quoted[3] ?? "" });
      continue;
    }
    const sign = take(SIGN)?.[0];
    if (!sign) throw new Stop(/["'“]/.test(text[at]!) ? "A quotation mark is not closed" : `“${String.fromCodePoint(text.codePointAt(at)!)}” means nothing in a sum`);
    tokens.push({ is: "sign", value: sign });
  }
  return tokens;
}

/** What binds tighter has the higher number; `^` and the minus before a number stand apart. */
const BINDS: Readonly<Record<string, number>> = { "=": 1, "!=": 1, "<": 1, "<=": 1, ">": 1, ">=": 1, "+": 2, "-": 2, "*": 3, "/": 3, "%": 3 };

/** The tree of a sum; throws a `Stop` that says what is wrong with it. */
export function parse(text: string): Expr {
  if (text.trim() === "") throw new Stop("This sum has no formula yet");
  if (text.length > MOST_LETTERS) throw new Stop("This sum is too long");
  const tokens = tokensOf(text);
  let at = 0;
  let depth = 0;
  const peek = (): Token => tokens[at] ?? END;
  const isSign = (sign: string) => peek().is === "sign" && peek().value === sign;
  const bindsNow = () => (peek().is === "sign" ? BINDS[peek().value] : undefined);
  const odd = () => new Stop(peek().is === "end" ? "This sum stops in the middle" : `“${peek().value}” stands where it does not belong`);
  const expect = (sign: string) => {
    if (!isSign(sign)) throw odd();
    at++;
  };
  const nested = <T>(inner: () => T): T => {
    if (++depth > DEEPEST) throw new Stop("This sum has too many brackets");
    const result = inner();
    depth--;
    return result;
  };

  const binary = (least: number): Expr => {
    let left = unary();
    for (;;) {
      const op = String(peek().value);
      const binds = bindsNow();
      if (binds === undefined || binds < least) return left;
      at++;
      left = { is: "op", op, left, right: binary(binds + 1) };
      // `1 < 2 < 3` has no plain meaning.
      if (binds === 1 && bindsNow() === 1) throw odd();
    }
  };
  const unary = (): Expr => {
    if (isSign("-") || isSign("+")) {
      const minus = isSign("-");
      at++;
      const of = nested(unary);
      return minus ? { is: "minus", of } : of;
    }
    const base = primary();
    if (!isSign("^")) return base;
    at++;
    return { is: "op", op: "^", left: base, right: nested(unary) };
  };
  const primary = (): Expr => {
    const token = peek();
    if (token.is === "end") throw odd();
    if (token.is === "sign") {
      expect("(");
      const inner = nested(() => binary(1));
      expect(")");
      return inner;
    }
    at++;
    const name = String(token.value);
    if (token.is !== "name") return { is: "value", value: token.value };
    if (isSign("(")) return call(name);
    if (!isSign(".")) return { is: "name", name };
    at++;
    const column = peek();
    if (column.is !== "name" && column.is !== "number") throw odd();
    at++;
    if (isSign(".")) throw odd();
    return { is: "column", table: name, column: String(column.value) };
  };
  const call = (name: string): Expr => {
    const takes = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
    if (!takes) throw new Stop(`There is no “${name}(…)” in sums`);
    expect("(");
    const args: Expr[] = [];
    if (!isSign(")")) {
      args.push(nested(() => binary(1)));
      while (isSign(",")) {
        at++;
        args.push(nested(() => binary(1)));
      }
    }
    expect(")");
    if (args.length < takes[0] || args.length > takes[1]) throw new Stop(`“${name}” takes ${takesWords(takes)}`);
    return { is: "call", name, args };
  };

  const tree = binary(1);
  if (peek().is !== "end") throw odd();
  return tree;
}

function takesWords([least, most]: readonly [number, number]): string {
  if (most === Infinity) return `at least ${least} value${least === 1 ? "" : "s"}`;
  return least === most ? `${least} value${least === 1 ? "" : "s"}` : `${least} or ${most} values`;
}
