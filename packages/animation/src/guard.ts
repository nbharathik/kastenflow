// A program can hold the window it is shown in: work that never ends in a sealed frame stops everything where the frame has no process
// of its own. So before a program is sent, every loop and every function in it gets a call to the frame's guard, which ends work that
// takes too long and names its line: a loop, a function that calls itself, a list of millions, a chain of promises. The program's own
// lines keep their numbers: nothing is put on a line of its own.

import { javascriptLanguage } from "@codemirror/lang-javascript";

/** The function the frame offers; it is given the line of the loop, and a second word when it is a function's. */
const CALL = "__loop";
const LOOPS = new Set(["ForStatement", "WhileStatement", "DoStatement"]);

/** What the parser made of the program, only as much as is read here. */
interface Node {
  name: string;
  from: number;
  to: number;
  firstChild: Node | null;
  nextSibling: Node | null;
  parent: Node | null;
}

/** Where the lines of a text begin, to tell the line of a place. */
const lineStarts = (code: string): number[] => {
  const starts = [0];
  for (let i = code.indexOf("\n"); i >= 0; i = code.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
};
function lineFinder(code: string): (at: number) => number {
  const starts = lineStarts(code);
  return (at) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid]! <= at) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
}

const childrenOf = (node: Node): Node[] => {
  const out: Node[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) out.push(child);
  return out;
};

/** The body of a loop: the statement after its head, or after `do`. */
function bodyOf(loop: Node): Node | null {
  const children = childrenOf(loop).filter((c) => !/Comment$/.test(c.name));
  if (loop.name === "DoStatement") return children[1] ?? null;
  return children.at(-1) ?? null;
}

/** The body of a function: its block, or what an arrow gives back. */
function bodyOfFunction(node: Node): Node | null {
  const children = childrenOf(node).filter((c) => !/Comment$/.test(c.name));
  if (node.name === "ArrowFunction") return children[children.findIndex((c) => c.name === "Arrow") + 1] ?? null;
  return children.some((c) => c.name === "ParamList") ? (children.findLast((c) => c.name === "Block") ?? null) : null;
}

const hasFault = (node: Node): boolean => node.name === "⚠" || childrenOf(node).some(hasFault);

interface Put {
  at: number;
  text: string;
  closes: boolean;
}

export interface Guarded {
  /** The program with the guard in its loops and functions; as it was when it cannot be read (the frame then tells the fault). */
  code: string;
  /** How many loops and functions were found. */
  loops: number;
  calls: number;
  /** The line where the writing was not understood and a loop or a function lost. Such code has no guard and must not run. */
  unread: number | null;
  /** The column of the program itself for one of the guarded code (both counted from 1). */
  column(line: number, column: number): number;
}

/**
 * The program as the parser can read it. It does not know a name with a usual value in curly brackets (`{ size = 3 }`), nor an arrow whose
 * brackets begin with a pattern that has one (`({ size } = {}) => …`). There it is given a longer writing with the same loops and
 * functions: `{ size:size = 3 }`, and `async` before the arrow. `back` finds a place of that text in the program itself.
 */
function readable(code: string): { tree: Node; back(at: number): number } {
  /** Where something was put in, in the program's own places, with its length. */
  const added = new Map<number, number>();
  let text = code;
  const back = (at: number): number => {
    let sum = 0;
    for (const [place, length] of [...added].sort((a, b) => a[0] - b[0])) {
      if (place + sum >= at) break;
      sum += length;
    }
    return at - sum;
  };
  // A pattern shows its next one only when the one before is right, so it is read again as long as there is something to put right.
  for (let round = 0; ; round++) {
    const cursor = javascriptLanguage.parser.parse(text).cursor();
    const top = cursor.node as unknown as Node;
    const more = new Map<number, string>();
    let faults = false;
    do {
      faults ||= cursor.name === "⚠";
      const at = cursor.from;
      if (added.has(back(at))) continue;
      if (cursor.name === "PatternProperty" || cursor.name === "Property") {
        const name = /^([\w$\u0080-\uffff]+)\s*=(?![=>])/.exec(text.slice(at, at + 200))?.[1];
        if (name) more.set(at, `${name}:`);
      } else if (cursor.name === "ParenthesizedExpression") {
        const next = (cursor.node as unknown as Node).nextSibling;
        if (next?.name === "⚠" && next.firstChild?.name === "Arrow") more.set(at, "async ");
      }
    } while (cursor.next());
    if (!faults || more.size === 0 || round === 40) return { tree: top, back };
    const parts: string[] = [];
    const places: [number, number][] = [];
    let from = 0;
    for (const [at, word] of [...more].sort((a, b) => a[0] - b[0])) {
      parts.push(text.slice(from, at), word);
      places.push([back(at), word.length]);
      from = at;
    }
    text = parts.join("") + text.slice(from);
    for (const [at, length] of places) added.set(at, length);
  }
}

/** The words that begin work which may go on: each has to belong to a loop or a function that got its guard. */
const BEGINS = new Set(["for", "while", "do", "function", "Arrow"]);

/**
 * Puts the guard into every loop and function. The parser also stumbles over other writing that is right, such as
 * `[a[0], a[1]] = [a[1], a[0]]`, and finds its way again after a few signs. So its fault alone says nothing: the frame's own engine tells
 * what is really wrong. Only where a loop or a function was lost in one the code gets no guard.
 */
export function guardCode(code: string): Guarded {
  const { tree, back } = readable(code);
  const line = lineFinder(code);
  const puts: Put[] = [];
  let loops = 0;
  let calls = 0;
  let begun = 0;
  let lost = false;
  const put = (body: Node, call: string, [open, close]: [string, string]): void => {
    if (body.name === "Block") puts.push({ at: back(body.from + 1), text: `${call};`, closes: false });
    else puts.push({ at: back(body.from), text: open + call + (open === "{" ? ";" : ","), closes: false }, { at: back(body.to), text: close, closes: true });
  };
  const walk = (node: Node): void => {
    if (BEGINS.has(node.name)) begun++;
    if (LOOPS.has(node.name)) {
      const body = bodyOf(node);
      if (body && body.name !== "ParenthesizedExpression" && body.name !== "ForSpec" && body.name !== "ForOfSpec" && body.name !== "ForInSpec") {
        loops++;
        begun -= node.name === "DoStatement" ? 2 : 1;
        // A head that was not understood says nothing sure about where the body is.
        lost ||= childrenOf(node).some((c) => /Spec$/.test(c.name) && hasFault(c));
        put(body, `${CALL}(${line(back(node.from))})`, ["{", "}"]);
      }
    } else {
      const body = bodyOfFunction(node);
      if (body) {
        calls++;
        if (childrenOf(node).some((c) => BEGINS.has(c.name))) begun--;
        put(body, `${CALL}(${line(back(node.from))},1)`, ["(", ")"]);
      }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  };
  walk(tree);
  if (begun !== 0 || lost) return { code, loops: 0, calls: 0, unread: firstBroken(code) ?? 1, column: (_, column) => column };
  // At one place what closes comes before what opens; of two that close the inner one is first, of two that open the outer one.
  const sorted = puts.map((p, i) => ({ ...p, i })).sort((a, b) => a.at - b.at || Number(b.closes) - Number(a.closes) || (a.closes ? b.i - a.i : a.i - b.i));
  const parts: string[] = [];
  let from = 0;
  for (const { at, text } of sorted) {
    parts.push(code.slice(from, at), text);
    from = at;
  }
  const starts = lineStarts(code);
  const column = (row: number, col: number): number => {
    const start = starts[row - 1] ?? 0;
    let added = 0;
    for (const { at, text } of sorted) {
      if (at < start || line(at) !== row) continue;
      if (at - start + added >= col - 1) break;
      added += text.length;
    }
    return Math.max(1, col - added);
  };
  return { code: parts.join("") + code.slice(from), loops, calls, unread: null, column };
}

/** Takes `await` out where a story is written with it: nothing waits in one, and `play` has done its work when it returns. */
export function withoutAwait(code: string): { code: string; line: number | null } {
  const tree = javascriptLanguage.parser.parse(code);
  const line = lineFinder(code);
  let first: number | null = null;
  const cuts: number[] = [];
  const walk = (node: Node, inAsync: boolean): void => {
    let within = inAsync;
    if (/^(?:Function|Arrow|Method)/.test(node.name)) within = childrenOf(node).some((c) => c.name === "async");
    if (node.name === "await" && !within) {
      cuts.push(node.from);
      first ??= line(node.from);
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child, within);
  };
  walk(tree.topNode as unknown as Node, false);
  let out = code;
  for (const at of cuts.reverse()) out = `${out.slice(0, at)}     ${out.slice(at + 5)}`;
  return { code: out, line: first };
}

/** The line where the writing first makes no sense, or null when it can be read. */
export function firstBroken(code: string): number | null {
  const cursor = javascriptLanguage.parser.parse(code).cursor();
  do {
    if (cursor.name === "⚠") {
      const at = cursor.from;
      // What is never closed is told at the end; the line that opened it helps more.
      return lineFinder(code)(Math.min(at, code.trimEnd().length));
    }
  } while (cursor.next());
  return null;
}

/** An animation's program as it is sent to its frame. `awaited` is the line of an `await` that was taken out. */
export function guardedProgram(program: string): { code: string; unread: number | null; awaited: number | null } {
  const { code, line } = withoutAwait(program);
  const guarded = guardCode(code);
  return { code: guarded.code, unread: guarded.unread, awaited: line };
}
