// What the steps of an answer come to, in plain words: "Read 3 pages, changed
// 1" for a run that is over, "Reading “Hotel ideas”" for the step it is on.
// Pure: the names of pages come from the caller.

import type { Part } from "../thread";
import { describeCall } from "../transcript";

export type ToolPart = Extract<Part, { kind: "tool" }>;

type Did = "searched" | "read" | "made" | "changed" | "moved" | "removed" | "other";

/** The first of these words in a tool's name says what it does. */
const VERBS: Record<string, Did> = Object.fromEntries(
  (
    [
      ["searched", "search find query list grep glob"],
      ["read", "read get describe view preview open fetch digest status lint check help render organise"],
      ["made", "create new make duplicate capture build from import"],
      ["moved", "move reorder parent"],
      ["removed", "trash delete"],
      ["changed", "append edit replace update set add remove rename apply write propose group restore resolve insert merge place transform fill undo save"],
    ] as [Did, string][]
  ).flatMap(([did, words]) => words.split(" ").map((word) => [word, did])),
);

const NOUNS: [RegExp, string][] = [
  [/^(board|boards)$/, "board"],
  [/^(deck|decks|slide|slides)$/, "deck"],
  [/^(diagram|diagrams)$/, "diagram"],
  [/^(task|tasks)$/, "to-do"],
  [/^(project|projects)$/, "project"],
  [/^(tag|tags)$/, "tag"],
  [/^(latex|file|resource)$/, "file"],
];
const ENDINGS: Record<string, string> = { md: "page", canvas: "board", deck: "deck", drawio: "diagram" };

/** The words of a tool's name; a server's name before it ("mcp__kasten__") is left out. */
const wordsOf = (name: string): string[] => name.replace(/^.*__/, "").toLowerCase().split(/[_\-\s]+/).filter(Boolean);

/** The tool a call is for and what it was given: `use_tool` stands in for the one it names. */
export function meant({ call }: Pick<ToolPart, "call">): { name: string; input: unknown } {
  const given = call.input as { tool?: unknown; arguments?: unknown } | null | undefined;
  const inner = /(^|__)use_tool$/.test(call.name) && typeof given?.tool === "string" ? given.tool.trim() : "";
  return inner ? { name: inner, input: given?.arguments } : { name: call.name, input: call.input };
}

/** What a tool does, by its name. */
export function whatItDoes(name: string): Did {
  const words = wordsOf(name);
  // "set_parent" puts a page elsewhere, and "add_tags" changes the page, not a tag.
  if (words.includes("parent")) return "moved";
  for (const word of words) if (VERBS[word]) return VERBS[word];
  return "other";
}

function nounOf(part: ToolPart, path?: string): string {
  const ending = path ? ENDINGS[path.slice(path.lastIndexOf(".") + 1)] : undefined;
  if (ending) return ending;
  if (path) return "file";
  for (const word of wordsOf(meant(part).name)) for (const [is, noun] of NOUNS) if (is.test(word)) return noun;
  return "page";
}

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export const REVIEW = /waiting for review/i;
export const PROPOSED = /pending[ _]review|proposal/i;

/** What a step says of itself. */
export const summaryOf = ({ call, result }: ToolPart): string => result?.summary.trim() || describeCall(call.name, call.input);

/** Whether a finished step waits for the person to review it. */
export const waitsForReview = (part: ToolPart): boolean => Boolean(part.result) && (REVIEW.test(summaryOf(part)) || PROPOSED.test(summaryOf(part)));

/** Whether a step did not work and there is nothing of it to review: the chat went on from it. */
export const wentWrong = (part: ToolPart): boolean => part.result?.ok === false && !waitsForReview(part);

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** One line for a run of steps: what was read and done, by how many pages rather than calls, and apart from it what needs a look. */
export function runWords(parts: readonly ToolPart[]): { done: string; looks: string } {
  const things: Record<Did, Map<string, string>> = { searched: new Map(), read: new Map(), made: new Map(), changed: new Map(), moved: new Map(), removed: new Map(), other: new Map() };
  let failed = 0;
  let waiting = 0;
  let staged = 0;
  let open = 0;
  parts.forEach((part, at) => {
    const { result } = part;
    if (!result) return void open++;
    if (!result.ok) return void failed++;
    if (waitsForReview(part)) return void waiting++;
    if (result.staged) return void staged++;
    const did = whatItDoes(meant(part).name);
    // Without a path, or in a search that names all it found, a call counts as one.
    if (did === "searched" || result.paths.length === 0) things[did].set(`#${at}`, nounOf(part));
    else for (const path of result.paths) things[did].set(path, nounOf(part, path));
  });
  // A page made and then written in was made; one read before it was changed is said once as well.
  for (const path of things.made.keys()) things.changed.delete(path);
  for (const path of [...things.made.keys(), ...things.changed.keys()]) things.read.delete(path);

  const said: string[] = [];
  let last = "";
  const add = (did: Did, verb: string) => {
    const found = [...things[did].values()];
    if (found.length === 0) return;
    const noun = found.every((n) => n === found[0]) ? found[0]! : "thing";
    said.push(`${verb} ${noun === last ? found.length : counted(found.length, noun)}`);
    last = noun;
  };
  if (things.searched.size > 0) said.push("searched your notes");
  add("read", "read");
  add("made", "made");
  add("changed", "changed");
  add("moved", "moved");
  add("removed", "removed");
  if (things.other.size > 0) said.push(said.length > 0 ? counted(things.other.size, "other step") : counted(things.other.size, "step"));
  const looks = [
    staged ? `${counted(staged, "change")} to review` : "",
    waiting ? (waiting === 1 ? "1 waits for you" : `${waiting} wait for you`) : "",
    failed ? `${failed} did not work` : "",
    open ? `${open} did not finish` : "",
  ];
  return { done: capital(said.join(", ")), looks: looks.filter(Boolean).join(" · ") };
}

const DOING: Record<Did, string> = { searched: "Searching", read: "Reading", made: "Making", changed: "Changing", moved: "Moving", removed: "Removing", other: "" };

/** What a step under way is about: the title or the words it was given, or the page it names. */
function aboutOf(input: unknown, nameOf: (path: string) => string): string {
  if (!input || typeof input !== "object") return "";
  const given = input as Record<string, unknown>;
  const text = (key: string) => (typeof given[key] === "string" ? (given[key] as string).trim() : "");
  const plain = text("title") || text("query") || text("name");
  if (plain) return plain;
  const path = text("path") || text("page") || text("note") || text("deck") || text("board");
  return path ? nameOf(path) : "";
}

/** The step under way: "Reading “Hotel ideas”". */
export function stepWords(part: ToolPart, nameOf: (path: string) => string): string {
  const { name, input } = meant(part);
  const did = whatItDoes(name);
  const about = aboutOf(input, nameOf);
  if (did === "other") return describeCall(name, input);
  if (did === "searched") return about ? `Searching for “${about}”` : "Searching your notes";
  return about ? `${DOING[did]} “${about}”` : `${DOING[did]} a ${nounOf(part)}`;
}
