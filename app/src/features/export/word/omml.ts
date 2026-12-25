// A formula as Word's own (OMML), from the MathML that KaTeX makes. Word lays it out and lets it be edited, as if it was typed there.

import { colorOf, fontOf, spaceOf, wordOf } from "./omml-text";
import { el, esc, val } from "./xml";

/** Thrown for what has no counterpart in Word: the caller writes the formula as its TeX. */
export class NoFormula extends Error {}

/** The colour KaTeX is told to write what it does not know in. */
export const UNKNOWN = "#cc0001";

/** Elements inside one another deeper than this are no formula a person wrote, and Word gives up on them. */
const DEEPEST = 60;

const NARY = /^[∑∏∐∫∬∭∮∯∰⋃⋂⨄⨆⋁⋀⨁⨂⨀]$/;
/** What ends the reach of a sum or an integral. */
const ENDS = /^[=≠<>≤≥≈≡∼≃≅→←↔⇒⇐⇔↦∈∉⊂⊆∣,;:+\-−±∓]$/;
const ACCENTS: Record<string, string> = { "^": "\u0302", ˆ: "\u0302", "~": "\u0303", "˜": "\u0303", ˉ: "\u0305", "¯": "\u0305", "˙": "\u0307", "¨": "\u0308", "⃗": "\u20d7", ˇ: "\u030c", "˘": "\u0306", "`": "\u0300", ˋ: "\u0300", "´": "\u0301", ˊ: "\u0301", "˚": "\u030a" };

interface Look {
  color: string | null;
  depth: number;
}

const kidsOf = (node: Element): Element[] => Array.from(node.children);
/** An empty place shows as a dotted box in Word, so one that is meant to be empty holds a character without a width. */
const arg = (name: string, inside: string): string => el(name, null, inside || run("\u200b", "", null));

function run(text: string, style: string, color: string | null): string {
  const look = el("w:rPr", null, el("w:rFonts", { "w:ascii": "Cambria Math", "w:hAnsi": "Cambria Math" }) + (color ? val("w:color", color) : ""));
  return el("m:r", null, (style ? el("m:rPr", null, style) : "") + look + el("m:t", { "xml:space": "preserve" }, esc(text)));
}

/** The one element that `node` comes down to, without the boxes round it that only space or size it. */
function core(node: Element | undefined): Element | undefined {
  let at = node;
  while (at && /^(?:mrow|mstyle|mpadded|mo|mi)$/.test(at.localName) && at.children.length === 1) at = at.firstElementChild!;
  return at;
}

const naryOf = (node: Element | undefined): string | null => {
  const at = core(node);
  return at?.localName === "mo" && NARY.test(wordOf(at)) ? wordOf(at) : null;
};
/** `sin`, `lim`: KaTeX puts the invisible sign of a function after its name. */
const isFunction = (node: Element | undefined): boolean => node !== undefined && /\u2061\s*$/.test(node.textContent ?? "");
const isFence = (node: Element | undefined): boolean => node?.localName === "mo" && node.getAttribute("fence") === "true";
const SCRIPTS = /^(?:msub|msup|msubsup|munder|mover|munderover)$/;

/** The parts of a script by what they are: the base, what is below, what is above. */
function scripts(node: Element): { base: Element | undefined; low: Element | undefined; high: Element | undefined } {
  const [base, one, two] = kidsOf(node);
  const up = node.localName === "msup" || node.localName === "mover";
  return { base, low: up ? undefined : one, high: up ? one : two };
}

/** Siblings, in order. A sum takes what follows it as what it is a sum of, and a function its argument. */
function row(nodes: readonly Element[], look: Look): string {
  let out = "";
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const base = SCRIPTS.test(node.localName) ? scripts(node).base : node;
    const nary = naryOf(base);
    if (nary) {
      let end = i + 1;
      while (end < nodes.length && !(nodes[end]!.localName === "mo" && ENDS.test(wordOf(nodes[end]!))) && !isFence(nodes[end])) end++;
      out += sum(nary, node, row(nodes.slice(i + 1, end), look), look);
      i = end - 1;
      continue;
    }
    // KaTeX writes the name and its invisible sign beside one another, or both in the base of a limit.
    const sign = nodes[i + 1];
    const apart = node.localName === "mi" && sign?.localName === "mo" && sign.textContent === "\u2061";
    if (apart || (SCRIPTS.test(node.localName) && isFunction(base))) {
      const from = apart ? i + 2 : i + 1;
      const end = argument(nodes, from);
      const of = row(nodes.slice(from, end), look);
      out += of ? el("m:func", null, arg("m:fName", one(node, look)) + arg("m:e", of)) : one(node, look);
      i = end - 1;
      continue;
    }
    out += one(node, look);
  }
  return out;
}

/** Where the argument of a function that begins at `from` ends: after its brackets, else after one thing. */
function argument(nodes: readonly Element[], from: number): number {
  let at = from;
  while (at < nodes.length && (nodes[at]!.localName === "mspace" || (nodes[at]!.localName === "mtext" && !wordOf(nodes[at]!).trim()))) at++;
  const first = nodes[at];
  if (!first || (first.localName === "mo" && !/^[([|‖∣]$/.test(wordOf(first)))) return from;
  if (wordOf(first) !== "(") return at + 1;
  let open = 0;
  for (let i = at; i < nodes.length; i++) {
    const word = nodes[i]!.localName === "mo" ? wordOf(nodes[i]!) : "";
    if (word === "(") open++;
    if (word === ")" && --open === 0) return i + 1;
  }
  return at + 1;
}

function sum(sign: string, node: Element, of: string, look: Look): string {
  const { low, high } = SCRIPTS.test(node.localName) ? scripts(node) : { low: undefined, high: undefined };
  const beside = !/^m(?:under|over)/.test(node.localName);
  const below = low ? one(low, look) : "";
  const above = high ? one(high, look) : "";
  const about = val("m:chr", sign) + val("m:limLoc", beside ? "subSup" : "undOvr") + (below ? "" : val("m:subHide", 1)) + (above ? "" : val("m:supHide", 1));
  return el("m:nary", null, el("m:naryPr", null, about) + el("m:sub", null, below) + el("m:sup", null, above) + arg("m:e", of));
}

/** Brackets that grow with what is in them. */
function fenced(nodes: readonly Element[], look: Look): string | null {
  const first = nodes[0];
  const last = nodes.at(-1);
  if (nodes.length < 2 || !(isFence(first) || isFence(last))) return null;
  const inner = nodes.slice(isFence(first) ? 1 : 0, isFence(last) ? -1 : undefined);
  const parts: Element[][] = [[]];
  let between = "";
  for (const node of inner) {
    if (!isFence(node)) parts.at(-1)!.push(node);
    else if (between && wordOf(node) !== between) return null;
    else {
      between = wordOf(node);
      parts.push([]);
    }
  }
  const sign = (node: Element | undefined) => (isFence(node) ? wordOf(node!).replace("∣", "|") : "");
  const about = val("m:begChr", sign(first)) + (between ? val("m:sepChr", between.replace("∣", "|")) : "") + val("m:endChr", sign(last));
  return el("m:d", null, el("m:dPr", null, about) + parts.map((part) => arg("m:e", row(part, look))).join(""));
}

/** What an element is in Word. */
function one(node: Element, outer: Look): string {
  const look: Look = { color: colorOf(node) ?? outer.color, depth: outer.depth + 1 };
  if (look.depth > DEEPEST || node.getAttribute("mathcolor") === UNKNOWN) throw new NoFormula();
  const kids = kidsOf(node);
  const all = () => fenced(kids, look) ?? row(kids, look);
  const at = (i: number) => (kids[i] ? one(kids[i], look) : "");
  switch (node.localName) {
    case "math":
    case "semantics":
      return at(0);
    case "mrow":
    case "mstyle":
    case "mpadded":
    case "mtd":
      return all();
    case "mi":
    case "mo":
    case "mn":
    case "mtext": {
      if (kids.length > 0) return all();
      const text = wordOf(node);
      return text ? run(text, fontOf(node), look.color) : "";
    }
    case "mspace": {
      if (node.getAttribute("linebreak") === "newline") return el("m:r", null, "<w:br/>");
      const space = spaceOf(node.getAttribute("width") ?? "");
      return space ? run(space, val("m:sty", "p"), null) : "";
    }
    case "mfrac": {
      const bare = /^0(?:px|em|pt)?$/.test(node.getAttribute("linethickness") ?? "");
      return el("m:f", null, (bare ? el("m:fPr", null, val("m:type", "noBar")) : "") + arg("m:num", at(0)) + arg("m:den", at(1)));
    }
    case "msqrt":
      return el("m:rad", null, el("m:radPr", null, val("m:degHide", 1)) + "<m:deg/>" + arg("m:e", all()));
    case "mroot":
      return el("m:rad", null, arg("m:deg", at(1)) + arg("m:e", at(0)));
    case "msub":
      return el("m:sSub", null, arg("m:e", at(0)) + arg("m:sub", at(1)));
    case "msup":
      return el("m:sSup", null, arg("m:e", at(0)) + arg("m:sup", at(1)));
    case "msubsup":
      return el("m:sSubSup", null, arg("m:e", at(0)) + arg("m:sub", at(1)) + arg("m:sup", at(2)));
    case "munder":
    case "mover":
    case "munderover":
      return stacked(node, look);
    case "mtable":
      return table(node, look);
    case "menclose":
      return enclosed(node.getAttribute("notation") ?? "", arg("m:e", all()));
    case "mphantom":
      return el("m:phant", null, el("m:phantPr", null, val("m:show", 0)) + arg("m:e", all()));
    default:
      throw new NoFormula();
  }
}

function stacked(node: Element, look: Look): string {
  const { base, low, high } = scripts(node);
  const inside = base ? one(base, look) : "";
  if (node.localName !== "munderover") {
    const mark = core(low ?? high);
    const sign = mark && mark.localName === "mo" && mark.children.length === 0 ? wordOf(mark) : "";
    const place = low ? "bot" : "top";
    if (sign === "‾" || sign === "_") return el("m:bar", null, el("m:barPr", null, val("m:pos", place)) + arg("m:e", inside));
    if (high && node.getAttribute("accent") === "true" && ACCENTS[sign]) return el("m:acc", null, el("m:accPr", null, val("m:chr", ACCENTS[sign])) + arg("m:e", inside));
    // A brace or an arrow over or under the words, as wide as they are.
    if (mark?.getAttribute("stretchy") === "true" && sign) return el("m:groupChr", null, el("m:groupChrPr", null, val("m:chr", sign) + val("m:pos", place) + val("m:vertJc", low ? "top" : "bot")) + arg("m:e", inside));
  }
  const below = low ? el("m:limLow", null, arg("m:e", inside) + arg("m:lim", one(low, look))) : inside;
  return high ? el("m:limUpp", null, arg("m:e", below) + arg("m:lim", one(high, look))) : below;
}

function enclosed(notation: string, inside: string): string {
  if (notation === "top" || notation === "bottom") return el("m:bar", null, el("m:barPr", null, val("m:pos", notation === "top" ? "top" : "bot")) + inside);
  const strikes = (/horizontalstrike/.test(notation) ? val("m:strikeH", 1) : "") + (/updiagonalstrike/.test(notation) ? val("m:strikeBLTR", 1) : "") + (/downdiagonalstrike/.test(notation) ? val("m:strikeTLBR", 1) : "");
  const bare = strikes && !/box/.test(notation) ? ["Top", "Bot", "Left", "Right"].map((side) => val(`m:hide${side}`, 1)).join("") : "";
  return el("m:borderBox", null, (bare || strikes ? el("m:borderBoxPr", null, bare + strikes) : "") + inside);
}

const SIDES: Record<string, string> = { left: "left", right: "right", center: "center" };

function table(node: Element, look: Look): string {
  const rows = kidsOf(node).filter((r) => r.localName === "mtr" || r.localName === "mlabeledtr");
  // KaTeX fills lines with cells that hold no part of the formula: the space round it, and its number.
  const number = (cell: Element) => cell.getAttribute("class")?.includes("eqn-num") ?? false;
  const cells = rows.map((r) => kidsOf(r).filter((cell) => !number(cell) && !cell.getAttribute("class")?.includes("glue")));
  // `\tag{1}`: one line as wide as the page, and its number at the end.
  if (node.getAttribute("width") === "100%" && rows.length === 1) {
    const [, formula, , tag] = kidsOf(rows[0]!);
    if (formula && tag) return one(formula, look) + run("\u2003\u2003", val("m:sty", "p"), null) + one(tag, look);
  }
  const numbers = rows.map((r) => kidsOf(r).filter(number).map((cell) => one(cell, look)).join(""));
  const aligned = (node.getAttribute("columnalign") ?? "").split(/\s+/);
  const width = Math.max(1, ...cells.map((r) => r.length));
  if (/^right left\b/.test(aligned.join(" ")) && node.getAttribute("columnspacing")?.startsWith("0em")) {
    const lines = cells.map((r, i) => r.map((cell) => one(cell, look)).join(run("&", "", null)) + (numbers[i] ? run("\u2003", "", null) + numbers[i] : ""));
    return el("m:eqArr", null, lines.map((line) => arg("m:e", line)).join(""));
  }
  const columns = Array.from({ length: width }, (_, i) => el("m:mc", null, el("m:mcPr", null, val("m:count", 1) + val("m:mcJc", SIDES[aligned[i] ?? aligned.at(-1) ?? ""] ?? "center"))));
  const body = cells.map((r) => el("m:mr", null, Array.from({ length: width }, (_, i) => arg("m:e", r[i] ? one(r[i], look) : "")).join("")));
  return el("m:m", null, el("m:mPr", null, val("m:plcHide", 1) + el("m:mcs", null, columns.join(""))) + body.join(""));
}

/** The inside of `<m:oMath>` for MathML as text; null when Word has nothing like it. */
export function ommlOf(mathml: string): string | null {
  const source = /<math[\s\S]*<\/math>/.exec(mathml)?.[0];
  if (!source) return null;
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.documentElement.localName !== "math") return null;
  try {
    return one(doc.documentElement, { color: null, depth: 0 }) || null;
  } catch (err) {
    if (err instanceof NoFormula) return null;
    throw err;
  }
}
