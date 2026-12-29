// The inputs a program asks for by name, read from its text without running it: `rows("sales")`, `picture("photo")`, `input("speed", 2)`
// and `inputs.speed`. A name that is put together while the program runs is not found; the program itself says when one is missing.

import type { AnimationInput } from "@kasten-slides/animation/file";

export type Asked = Pick<AnimationInput, "name" | "kind">;

/** A name in quotes; the opening one is the second group of what it stands in. */
const NAME = String.raw`(["'\`])([A-Za-z_$][\w$]{0,59})\2`;
const CALLS = new RegExp(String.raw`(?<![\w$.])([rR]ows|[pP]icture|[iI]mage|[iI]nput)\(\s*${NAME}\s*(?:,\s*([^\s,)]+))?`, "g");
const FIELDS = new RegExp(String.raw`(?<![\w$.])inputs(?:\??\.([A-Za-z_$][\w$]{0,59})(?![\w$]|\s*\()|(?:\?\.)?\[\s*${NAME}\s*\])`, "g");

/** The code without its comments; words in quotes stay. */
const withoutComments = (code: string): string => code.replace(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\[^])*`)|\/\/[^\n]*|\/\*[^]*?\*\//g, (_, words?: string) => words ?? " ");

/** Every input the program names, in the order it does; what it is used for says its kind. */
export function askedInputs(code: string): Asked[] {
  const text = withoutComments(code);
  const kinds = new Map<string, { at: number; kind: AnimationInput["kind"]; sure: boolean }>();
  const add = (at: number, name: string, kind: AnimationInput["kind"], sure: boolean) => {
    const known = kinds.get(name);
    if (!known || (sure && !known.sure)) kinds.set(name, { at: Math.min(at, known?.at ?? at), kind, sure });
  };
  for (const { index, 1: call, 3: name, 4: usual } of text.matchAll(CALLS)) {
    const what = call!.toLowerCase();
    if (what === "input") add(index, name!, usual !== undefined && Number.isFinite(Number(usual)) ? "number" : "text", usual !== undefined);
    else add(index, name!, what === "rows" ? "table" : "picture", true);
  }
  for (const { index, 1: field, 3: name } of text.matchAll(FIELDS)) add(index, (field ?? name)!, "text", false);
  return [...kinds].sort(([, a], [, b]) => a.at - b.at).map(([name, { kind }]) => ({ name, kind }));
}

/** What the program asks for and is not given. */
export const missingInputs = (code: string, inputs: readonly AnimationInput[]): Asked[] => askedInputs(code).filter(({ name }) => !inputs.some((input) => input.name === name));

/** A name a program can use for data called `words`, that no input has yet. */
export function freshInputName(words: string, taken: readonly string[]): string {
  const plain = words.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, " ").trim().toLowerCase().split(" ");
  const joined = plain.map((word, i) => (i === 0 ? word : word[0]!.toUpperCase() + word.slice(1))).join("").slice(0, 40);
  const base = /^[a-z]/.test(joined) ? joined : `data${joined}`;
  let name = base;
  for (let n = 2; taken.includes(name); n++) name = `${base}${n}`;
  return name;
}
