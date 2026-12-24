// A program can hold the window it is shown in: a loop that never ends in a sealed frame stops everything where the frame has no
// process of its own. So before a program is sent, every loop in it gets a call to the frame's guard, which ends a loop that runs too
// long and names its line. The program's own lines keep their numbers: nothing is put on a line of its own.

import { javascriptLanguage } from "@codemirror/lang-javascript";

/** The function the frame offers; it is given the line of the loop. */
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
function lineFinder(code: string): (at: number) => number {
  const starts = [0];
  for (let i = code.indexOf("\n"); i >= 0; i = code.indexOf("\n", i + 1)) starts.push(i + 1);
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

export interface Guarded {
  /** The program with its loops guarded; as it was when it cannot be read (the frame then tells the fault). */
  code: string;
  loops: number;
}

/** Puts the guard into every loop. Text that is not a program is left as it is. */
export function guardLoops(code: string): Guarded {
  const tree = javascriptLanguage.parser.parse(code);
  const line = lineFinder(code);
  const puts: { at: number; text: string; order: number }[] = [];
  let loops = 0;
  let broken = false;
  const walk = (node: Node): void => {
    if (node.name === "⚠") broken = true;
    if (LOOPS.has(node.name)) {
      const body = bodyOf(node);
      if (body && body.name !== "ParenthesizedExpression" && body.name !== "ForSpec" && body.name !== "ForOfSpec" && body.name !== "ForInSpec") {
        loops++;
        const call = `${CALL}(${line(node.from)});`;
        if (body.name === "Block") puts.push({ at: body.from + 1, text: call, order: 0 });
        else {
          puts.push({ at: body.from, text: `{${call}`, order: 0 });
          // The closing brace of an outer loop comes after an inner one's at the same place.
          puts.push({ at: body.to, text: "}", order: 1 });
        }
      }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  };
  walk(tree.topNode as unknown as Node);
  if (broken) return { code, loops: 0 };
  let out = code;
  for (const put of puts.map((p, i) => ({ ...p, i })).sort((a, b) => b.at - a.at || a.order - b.order || b.i - a.i)) out = out.slice(0, put.at) + put.text + out.slice(put.at);
  return { code: out, loops };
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
