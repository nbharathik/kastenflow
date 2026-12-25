// A widget is live only in the app. Here it is the words and values it holds,
// read from its lines: nothing is worked out, nothing is asked of the vault.

import type { Block, Inline, Item } from "./tree";

interface Part {
  kind: string;
  title: string;
  /** How far in its `- ` stands; -1 for the first part. */
  dash: number;
  own: [key: string, value: string][];
  parts: Part[];
}

const KINDS = new Set("clock countdown counter progress button list number habit chart box columns tabs text table slider choice field steps sum form".split(" "));
const LONGEST = 64 * 1024;
const DEEPEST = 24;

/** The blocks a widget reads as, or null for one that is to be shown as it is written. */
export function widgetBlocks(source: string): Block[] | null {
  const root = source.length > LONGEST ? null : read(source);
  if (!root || !KINDS.has(root.kind) || Number(one(root, "version") ?? 1) > 1) return null;
  const out: Block[] = [];
  write(root, out, 0);
  return out.length > 0 ? out : null;
}

function read(source: string): Part | null {
  const open: Part[] = [];
  for (const line of source.split("\n")) {
    const text = line.trim();
    if (text === "" || text.startsWith("#")) continue;
    const indent = line.slice(0, line.search(/\S/)).replace(/\t/g, "  ").length;
    const dash = open.length > 0 && /^-(\s|$)/.test(text);
    const [, name = "", value = ""] = /^([^:]*):?(.*)$/.exec(dash ? text.slice(1) : text) ?? [];
    const key = name.trim().toLowerCase();
    while (open.length > 1 && open.at(-1)!.dash >= indent) open.pop();
    if (open.length === 0 || dash) {
      const part: Part = { kind: key, title: value.trim(), dash: dash ? indent : -1, own: [], parts: [] };
      open.at(-1)?.parts.push(part);
      open.push(part);
    } else {
      open.at(-1)!.own.push([key, value.trim()]);
    }
  }
  return open[0] ?? null;
}

const all = (part: Part, key: string): string[] => part.own.filter(([k]) => k === key).map(([, value]) => value);
const one = (part: Part, key: string): string | undefined => all(part, key)[0];
const text = (words: string): Inline[] => [{ type: "text", text: words }];
/** The cells of a row; `\|` is a bar inside one. */
const cells = (row: string): Inline[][] => row.split(/(?<!\\)\|/).map((cell) => text(cell.trim().replaceAll("\\|", "|")));

function write(part: Part, out: Block[], depth: number): void {
  const { title } = part;
  const say = (...lines: (string | undefined)[]) => {
    const said = lines.filter((line) => line);
    if (said.length > 0) out.push({ type: "paragraph", children: said.flatMap((line, i): Inline[] => [...(i > 0 ? [{ type: "break" } as const] : []), ...text(line!)]) });
  };
  /** `Name: words`, or whichever of the two there is. */
  const named = (words: string | undefined) => [title, words].filter(Boolean).join(": ");
  const amount = (value: string | undefined) => [value, one(part, "unit")].filter(Boolean).join(" ");

  switch (part.kind) {
    case "counter":
    case "progress": {
      const goal = one(part, "goal");
      say(named(one(part, "from") ? undefined : amount(goal ? `${one(part, "value") ?? 0} of ${goal}` : (one(part, "value") ?? "0"))));
      break;
    }
    case "slider":
    case "choice":
    case "field":
      say(named(amount(one(part, "value"))));
      break;
    case "sum":
      say(named(one(part, "formula")), one(part, "note"));
      break;
    case "countdown":
      say(named(one(part, "to") ?? one(part, "timer")));
      break;
    case "clock":
      say(title, ...all(part, "zone"));
      break;
    case "habit":
      say(named(one(part, "done")));
      break;
    case "text":
      say(title, ...all(part, "more"));
      break;
    case "steps": {
      const done = new Set((one(part, "done") ?? "").split(",").map(Number));
      const items = all(part, "step").map((step, i): Item => ({ checked: done.has(i + 1), children: [{ type: "paragraph", children: text(step) }] }));
      say(title);
      if (items.length > 0) out.push({ type: "list", ordered: false, start: 1, loose: false, items });
      break;
    }
    case "chart":
    case "table": {
      const rows = all(part, "row").map(cells);
      say(title);
      if (rows.length > 0) out.push({ type: "table", align: [], head: cells(one(part, "columns") ?? ""), rows });
      break;
    }
    case "form":
      // What it asks for; it can only be filled in in the app.
      say(title, one(part, "help"), all(part, "ask").map((ask) => ask.replace(/\s*\(required\)$/i, "")).join(", "));
      break;
    default:
      say(title);
  }
  if (depth < DEEPEST) for (const inner of part.parts) write(inner, out, depth + 1);
}
