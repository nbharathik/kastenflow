// Code pasted on a slide becomes a code block. It is taken for code when where it was copied from says so (an editor, a page's code box,
// a Markdown fence), or when most of its lines can hardly be anything else: words that are only words stay words.

import type { Element } from "@kasten-slides/wasm";

import { usualLanguage } from "../canvas/code-slot.ts";
import { insertPlaced } from "../insert-composite.ts";
import type { EditorSession } from "../session/session.ts";
import type { ClipContents } from "./format.ts";

export interface PastedCode {
  code: string;
  /** What the colouring calls the language; null where nothing says. */
  language: string | null;
}

/** What other programs call a language, where the colouring has another name for it. */
const NAMES: Readonly<Record<string, string>> = { javascriptreact: "javascript", typescriptreact: "typescript", js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", py: "python", rs: "rust", sh: "bash", shell: "bash", zsh: "bash", shellscript: "bash", console: "bash", yml: "yaml", "c++": "cpp", cs: "csharp", golang: "go", rb: "ruby", makefile: "make", jsonc: "json", scss: "css", less: "css" };
/** Kinds of text that an editor holds and that are no code. */
const WORDS: ReadonlySet<string> = new Set(["plaintext", "markdown", "text", "txt", "md", "restructuredtext"]);

const named = (name: string | undefined): string | null => {
  const key = name?.trim().toLowerCase() ?? "";
  return key === "" || WORDS.has(key) ? null : (NAMES[key] ?? key);
};

/** Whole lines that code has and prose does not. */
const CODE_LINE = [
  /[;{}]\s*$/,
  /^\s*(\/\/|\/\*|\*\/|#include\b|#!|<\/?[a-z][\w-]*[\s>/])/i,
  /^\s*(def|class|if|elif|for|while|with|try|except|else)\b.*:\s*$/,
  /^\s*(import|from)\s+[\w.{*"'][^,.!?]*$/,
  /^\s*(const|let|var|pub|fn|func|function|return|export|async|await|static|public|private|package|use|struct|enum|impl)\s+\S+.*[^.!?]$/,
  /^\s*(npm|npx|pnpm|yarn|pip|cargo|git|docker|sudo|curl|brew|apt)\s+[\w-]+/,
  /^\s*(\$ )?(cd|ls|mkdir|cat|source|echo|export)\s+[\w./~"$=:-]+$/,
  /^\s*(select|insert into|update|create table|delete from)\s.+/i,
  /^\s*[\w.[\]'"]+\s*(=|:=|\+=|-=|=>|\|>)\s*\S+/,
  /^\s*(@|\$ |>>> )?[\w.]+\(.*\)\s*(->.*)?$/,
  /^\s*[\])}]+[,;]?\s*$/,
];
/** Lines that may be code or notes, which neither count for it nor against it. */
const EITHER = /^\s*(#|--|\.\.\.|return$|pass$|break$|end$|"""|''')/;
/** What a list or a heading begins with. */
const LIST = /^\s*([-*•◦▪]\s|\d{1,3}[.)]\s|#{1,6}\s\S)/;

/** Whether plain lines read as code: two or more, and four in five of those that say anything. */
export function readsAsCode(text: string): boolean {
  const lines = text.split(/\r\n?|\n/).filter((line) => line.trim() !== "");
  const telling = lines.filter((line) => !EITHER.test(line));
  if (lines.length < 2 || telling.length === 0) return false;
  const code = telling.filter((line) => !LIST.test(line) && CODE_LINE.some((look) => look.test(line))).length;
  return code >= 2 && code / telling.length >= 0.8;
}

/** The language of code that does not say it, from what only that language writes; null when nothing does. */
export function languageBySight(code: string): string | null {
  const signs: [string, RegExp][] = [
    ["html", /^\s*<(!doctype|html|div|body|head|span|p|ul|script)\b/i],
    ["json", /^\s*[{[]\s*("[^"]*"\s*:|[{["\d])[\s\S]*[}\]]\s*$/],
    ["cpp", /^\s*#include\b/m],
    ["rust", /\b(fn \w+|let mut |println!|impl\b.*\{)/],
    ["go", /^\s*(package \w+|func [\w(])|:= /m],
    ["python", /^\s*(def \w+\(.*:|class \w+.*:|from \w[\w.]* import|elif |import \w+( as \w+)?\s*$)|^\s*for \w+ in .*:|\bprint\(/m],
    ["typescript", /\b(interface \w+ \{|type \w+ =|(const|let|function) .*: ?(string|number|boolean|void)\b)/],
    ["java", /\b(public|private) (static |final )?(class|void|int|String)\b/],
    ["javascript", /\b(const|let|var) \w+ ?=|=>|\bfunction\b|console\.log/],
    ["sql", /^\s*(select|insert into|update|create table|delete from)\s/i],
    ["bash", /^\s*(#!.*sh|\$ |npm |npx |pnpm |pip |cargo |git |docker |sudo |curl |cd )/m],
    ["css", /^[^\n{]+\{\s*[\w-]+\s*:/],
  ];
  return signs.find(([, sign]) => sign.test(code))?.[0] ?? null;
}

/** The code of a page whose words are all in one box for code, or in an editor's fixed letters. */
function codeOfHtml(html: string, text: string): PastedCode | null {
  if (!/<pre[\s>]|white-space:\s*pre/i.test(html)) return null;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const boxes = body.querySelectorAll("pre");
  const bare = (words: string | null | undefined): string => (words ?? "").replace(/\s+/g, "");
  const [box] = boxes;
  if (box && boxes.length === 1 && bare(box.textContent) === bare(body.textContent)) {
    const names = [box, ...box.querySelectorAll("code")].map((node) => /\b(?:language|lang|highlight-source)-([\w+#-]+)/.exec(node.className)?.[1]);
    return { code: text || (box.textContent ?? ""), language: named(names.find(Boolean)) };
  }
  const first = body.querySelector<HTMLElement>("[style*='white-space']");
  const typewriter = first && bare(first.textContent) === bare(body.textContent) && /monospace|consolas|menlo|monaco|courier/i.test(first.getAttribute("style") ?? "");
  return typewriter ? { code: text, language: null } : null;
}

/** The code the clipboard holds, when code is what it holds. */
export function codeOf({ text, html, mode }: Pick<ClipContents, "html" | "text" | "mode">): PastedCode | null {
  const whole = text.replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, "");
  if (whole === "") return null;
  const fence = /^(```|~~~)([^\n`]*)\n([\s\S]*?)\n?\1$/.exec(whole);
  if (fence && !fence[3]?.includes(fence[1] ?? "```")) return { code: fence[3] ?? "", language: named(fence[2]) };
  if (mode && WORDS.has(mode)) return null;
  // One word copied from an editor is a word.
  const says = /[\s(){}=;]/.test(whole);
  const found = mode && says ? { code: whole, language: named(mode) } : says ? codeOfHtml(html, whole) : null;
  if (found) return { code: found.code.replace(/\s+$/, ""), language: found.language ?? languageBySight(found.code) };
  return readsAsCode(whole) ? { code: whole, language: languageBySight(whole) } : null;
}

/** Puts the code on the slide as a code block: in an empty slot, the free place or at the pointer. One step of undo. */
export function insertCode(session: EditorSession, { code, language }: PastedCode, at?: { x: number; y: number }): string | undefined {
  const lines = code.split("\n");
  const longest = Math.max(...lines.map((line) => line.length));
  const size = { w: Math.min(840, Math.max(400, longest * 11 + 48)), h: Math.min(420, Math.max(96, lines.length * 24 + 48)) };
  const block = { type: "code", id: "", language: language ?? usualLanguage(session), code, theme: "dark" } as Element;
  return insertPlaced(session, block, size, { slots: "code", fit: "fill", at });
}
