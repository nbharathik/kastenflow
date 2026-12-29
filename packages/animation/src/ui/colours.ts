// The parts of a program that get a colour of their own, found with the parser of JavaScript the package has already.

import { javascriptLanguage } from "@codemirror/lang-javascript";

export type Ink = "word" | "text" | "number" | "note" | "call";
export interface Piece {
  text: string;
  ink: Ink | null;
}

/** A longer program is shown in one colour, so that typing stays quick. */
const MOST = 40_000;

const KINDS: Record<string, Ink> = {
  String: "text",
  TemplateString: "text",
  RegExp: "text",
  Number: "number",
  BooleanLiteral: "number",
  null: "number",
  LineComment: "note",
  BlockComment: "note",
};
/** The words of the language are nodes named as they are written. */
const WORD = /^(?:async|await|break|case|catch|class|const|continue|default|delete|do|else|extends|finally|for|function|if|in|instanceof|let|new|of|return|static|super|switch|this|throw|try|typeof|var|void|while|yield)$/;

/** The code in pieces, one after the other, that together are exactly the code. */
export function pieces(code: string): Piece[] {
  if (code.length > MOST) return [{ text: code, ink: null }];
  const out: Piece[] = [];
  let at = 0;
  const add = (from: number, to: number, ink: Ink): void => {
    if (from < at || to <= from) return;
    if (from > at) out.push({ text: code.slice(at, from), ink: null });
    out.push({ text: code.slice(from, to), ink });
    at = to;
  };
  javascriptLanguage.parser.parse(code).iterate({
    enter(node) {
      // A template with code in it is gone into, so that its code has its own colours; the words between stay plain.
      if (node.name === "TemplateString" && node.node.getChild("Interpolation")) return;
      const ink = KINDS[node.name] ?? (WORD.test(node.name) ? "word" : undefined);
      if (ink) {
        add(node.from, node.to, ink);
        return false;
      }
      if (node.name === "VariableName" && node.node.parent?.name === "CallExpression" && node.node.parent.firstChild?.from === node.from) add(node.from, node.to, "call");
      return;
    },
  });
  if (at < code.length) out.push({ text: code.slice(at), ink: null });
  return out;
}
