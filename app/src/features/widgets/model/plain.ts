// A widget as a person would write it in a note, for exports and for places
// that cannot draw one.

import { read } from "./read";
import type { Results } from "./results";
import { filled, keyOf, partFigure, pickedOf, results, tickedOf } from "./results";
import { tableOf } from "./rows";
import { figure } from "./sums";
import { all, daysOf, isBox, num, one, optionOf, pick } from "./table";
import type { Part, Value } from "./types";

const SHOWN = "(shown in KastenFlow)";
/** So wide a column is filled up with spaces; a longer cell just goes on. */
const WIDEST = 40;

function todayHere(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(now.getFullYear()).padStart(4, "0")}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The words of a widget, one line for each thing in it. A block that cannot be drawn is its own text. */
export function plain(source: string, today = todayHere()): string {
  const { part } = read(source);
  if (!part) return source.trim();
  return linesOf(part, results(part, new Map(), today), today).join("\n");
}

const said = (title: string, value: string): string => [title, value].filter(Boolean).join(": ");

/** What a question asks, in words: “Tasks due this week”. */
function question(part: Part): string {
  const pages = pick(part, "show") === "pages";
  const state = pages ? "" : pick(part, "state");
  const when = pick(part, "when");
  const words = [state === "done" ? "Done" : state === "open" ? "Open" : "", pages ? "pages" : "tasks", when && when !== "any" ? (when === "no day" ? "without a day" : when) : ""];
  const text = words.filter(Boolean).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function amount(part: Part): string {
  const goal = num(part, "goal");
  const unit = one(part, "unit");
  const now = num(part, "value") ?? 0;
  if (goal === undefined || (part.kind === "progress" && unit === "%")) return figure(now, { unit });
  return `${figure(now)} of ${figure(goal, { unit })}`;
}

function rowsOf(part: Part, found: Results, today: string): string[] {
  const table = tableOf(part, today, found.env);
  const cell = (value: Value) => (value === null ? "" : partFigure(part, value));
  const body = table.rows.map((row) => row.map((one) => ("value" in one ? cell(one.value) : "–")));
  const lines = table.titles.some(Boolean) ? [table.titles, ...body] : body;
  const widths = table.titles.map((_, index) => Math.min(WIDEST, Math.max(...lines.map((line) => line[index]?.length ?? 0))));
  return lines.map((line) => line.map((text, index) => text.padEnd(widths[index]!)).join(" | ").trimEnd());
}

function linesOf(part: Part, found: Results, today: string): string[] {
  const { kind, title } = part;
  const own = found.byPath.get(keyOf(part.path));
  const value: Value = own && "value" in own ? own.value : null;
  if (isBox(kind)) return [title, ...part.parts.flatMap((child) => linesOf(child, found, today))].filter(Boolean);
  switch (kind) {
    case "clock": {
      const zones = all(part, "zone").map((zone) => optionOf(zone).label);
      return [said(title, zones.length > 0 ? `the time in ${zones.join(", ")}` : "the time")];
    }
    case "countdown":
      return [said(title, one(part, "to") || (one(part, "timer") ? `a timer of ${one(part, "timer")}` : ""))];
    case "counter":
      return [said(title, amount(part))];
    case "progress":
      return [pick(part, "from") ? `${title || "Progress"} ${SHOWN}` : said(title, amount(part))];
    case "list":
    case "number":
      return [`${title || question(part)} ${SHOWN}`];
    case "habit": {
      const days = daysOf(one(part, "done") ?? "");
      const last = days[days.length - 1];
      return [said(title, last ? `${days.length} ${days.length === 1 ? "day" : "days"}, the last on ${figure(last)}` : "no days yet")];
    }
    case "table":
    case "chart":
      if (all(part, "row").length === 0) return [`${title || (one(part, "table") ? "A table of this page" : question(part))} ${SHOWN}`];
      return [title, ...rowsOf(part, found, today)].filter(Boolean);
    case "text":
      return [title, ...all(part, "more")].filter(Boolean).map((text) => filled(text, found.byName));
    case "steps": {
      const ticked = new Set(tickedOf(part));
      return [title, ...all(part, "step").map((step, index) => `[${ticked.has(index + 1) ? "x" : " "}] ${step}`)].filter(Boolean);
    }
    case "choice":
      return [said(title, pickedOf(part)?.label ?? "–")];
    case "field":
    case "slider":
      return [said(title, partFigure(part, value))];
    case "sum":
      return [said(title, partFigure(part, value)) + (one(part, "note") ? ` (${one(part, "note")})` : "")];
    case "button":
      return [`${title || "Button"} (a button in KastenFlow)`];
    case "form":
      return [`${title || `A form for #${(one(part, "tag") ?? "").replace(/^#/, "")}`} ${SHOWN}`];
    default:
      return title ? [title] : [];
  }
}
