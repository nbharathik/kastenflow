// `[[Title]]`, `[[Title#Heading|alias]]` and `![[Embed]]` for the Markdown
// parser, by the desktop app's rules: no bracket and no line break inside, at
// least one character, and `\[[` is only text.

import type { Extension as FromMarkdown, CompileContext, Token } from "mdast-util-from-markdown";
import type { gfm } from "micromark-extension-gfm";

type Code = number | null;
type State = (code: Code) => State | undefined;
interface Effects {
  enter(type: string): void;
  exit(type: string): void;
  consume(code: Code): void;
}

const BANG = 33;
const OPEN = 91;
const CLOSE = 93;
const isLineEnding = (code: Code) => code !== null && code < -2;
/** The longest link looked for, so that a page full of `[[` is still read in one pass. */
const LONGEST = 2000;

function tokenize(effects: Effects, ok: State, nok: State): State {
  let size = 0;
  const start: State = (code) => {
    effects.enter("wikiLink");
    if (code === BANG) {
      effects.enter("wikiLinkEmbed");
      effects.consume(code);
      effects.exit("wikiLinkEmbed");
      return first;
    }
    return first(code);
  };
  const first: State = (code) => {
    if (code !== OPEN) return nok(code);
    effects.enter("wikiLinkMarker");
    effects.consume(code);
    return second;
  };
  const second: State = (code) => {
    if (code !== OPEN) return nok(code);
    effects.consume(code);
    effects.exit("wikiLinkMarker");
    effects.enter("wikiLinkValue");
    return value;
  };
  const value: State = (code) => {
    if (code === null || isLineEnding(code) || code === OPEN || size > LONGEST) return nok(code);
    if (code === CLOSE) {
      if (size === 0) return nok(code);
      effects.exit("wikiLinkValue");
      effects.enter("wikiLinkMarker");
      effects.consume(code);
      return last;
    }
    size++;
    effects.consume(code);
    return value;
  };
  const last: State = (code) => {
    if (code !== CLOSE) return nok(code);
    effects.consume(code);
    effects.exit("wikiLinkMarker");
    effects.exit("wikiLink");
    return ok;
  };
  return start;
}

const construct = { name: "wikiLink", tokenize, add: "before" };

/** The syntax. The parser's own types know only its own token names, so this one is given as it is. */
export const wikiSyntax = { text: { [OPEN]: construct, [BANG]: construct } } as unknown as ReturnType<typeof gfm>;

interface WikiNode {
  type: "wikiLink";
  value: string;
  embed: boolean;
}

const top = (context: CompileContext) => context.stack[context.stack.length - 1] as unknown as WikiNode;

export const wikiFromMarkdown = {
  enter: {
    wikiLink(this: CompileContext, token: Token) {
      this.enter({ type: "wikiLink", value: "", embed: false } as never, token);
    },
  },
  exit: {
    wikiLinkEmbed(this: CompileContext) {
      top(this).embed = true;
    },
    wikiLinkValue(this: CompileContext, token: Token) {
      top(this).value = this.sliceSerialize(token);
    },
    wikiLink(this: CompileContext, token: Token) {
      this.exit(token);
    },
  },
} as unknown as FromMarkdown;

/** The parts of a link's inner text. A bar in a table's cell is written `\|`. */
export function wikiParts(value: string): { target: string; heading: string; alias: string } {
  const text = value.replace(/\\\|/g, "|");
  const bar = text.indexOf("|");
  const head = bar < 0 ? text : text.slice(0, bar);
  const hash = head.indexOf("#");
  return {
    target: (hash < 0 ? head : head.slice(0, hash)).trim(),
    heading: hash < 0 ? "" : head.slice(hash + 1).trim(),
    alias: bar < 0 ? "" : text.slice(bar + 1).trim(),
  };
}
