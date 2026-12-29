// What a "/" typed in a text box offers: how the words are set first, then everything that can be put on the slide, from the same list as
// the Insert gallery. The "/" counts at the start of a line and after a space, so a date, a path and "and/or" are only words.

import { type CommandContext, commandOf } from "../commands/index.ts";
import { STYLE_ORDER, setParagraphStyle, styleLabel, styleNames } from "../commands/text-style.ts";
import { type PaletteItem, paletteItems } from "../dialogs/insert-items.ts";
import { rank } from "../dialogs/palette-rank.ts";
import type { IconName } from "../ui/icons.ts";

export interface SlashItem {
  id: string;
  group: string;
  label: string;
  keywords: readonly string[];
  icon?: IconName;
  /** A preset shape, drawn small beside the name. */
  shape?: string;
  /** It acts on the words, so the box stays open. */
  inText: boolean;
  run(context: CommandContext): void | Promise<void>;
}

/** The most rows the list holds while something is typed. */
const MOST = 12;

/** What is typed after the "/" the caret stands behind, "" right after it, null where there is none. */
export function slashQuery(before: string | null): string | null {
  const found = before === null ? null : /(?:^|\s)\/([^\s/][^/\n]{0,24})?$/.exec(before);
  return found ? (found[1] ?? "") : null;
}

/** The same for code, where a slash is most often code: only one that is the first thing in an empty box counts. */
export function codeQuery(before: string | null, whole: string | null): string | null {
  const query = slashQuery(before);
  return query !== null && whole === `/${query}` ? query : null;
}

/** The parts of the gallery that are things to put on the slide. */
const THINGS: ReadonlySet<string> = new Set(["Text & content", "Media", "Shapes & lines", "Data", "Pages & links", "Smart parts"]);
/** The ones that go into the words. */
const IN_TEXT: ReadonlySet<string> = new Set(["palette.emoji", "palette.text.link"]);
/** The styles worth a row: the ones that begin a line of their own. */
const STYLES: ReadonlySet<string> = new Set(STYLE_ORDER.filter((name) => ["title", "subtitle", "quote", "caption"].includes(name)));

function textItems(context: CommandContext): SlashItem[] {
  const list = (id: string, label: string, icon: IconName, keywords: readonly string[], style: "disc" | "decimal"): SlashItem => ({
    id,
    group: "Text",
    label,
    icon,
    keywords,
    inText: true,
    run: ({ ui }) => ui.state.text?.setListStyle(style),
  });
  return [
    list("slash.bullets", "Bulleted list", "list", ["bullets", "points"], "disc"),
    list("slash.numbers", "Numbered list", "list-ordered", ["numbers", "ordered"], "decimal"),
    {
      id: "slash.plain",
      group: "Text",
      label: "Plain text",
      icon: "type",
      keywords: ["paragraph", "words", "no list"],
      inText: true,
      run: (ctx) => {
        ctx.ui.state.text?.setListStyle(null);
        setParagraphStyle(ctx, null);
      },
    },
    ...styleNames(context.session.deck.theme)
      .filter((name) => STYLES.has(name))
      .map((name): SlashItem => ({ id: `slash.style-${name}`, group: "Text", label: styleLabel(name), icon: "type", keywords: name === "title" ? ["heading", "headline"] : ["style"], inText: true, run: (ctx) => setParagraphStyle(ctx, name) })),
  ];
}

const thing = (item: PaletteItem): SlashItem => ({
  id: item.id,
  group: item.group,
  label: item.label.replace(/…$/, ""),
  keywords: item.keywords ?? [],
  ...(item.icon ? { icon: item.icon } : {}),
  ...(item.shape ? { shape: item.shape } : {}),
  inText: IN_TEXT.has(item.id),
  run: item.run,
});

/** What is written: the words of a box, a box for code, or a cell of a table. */
export type SlashPlace = "words" | "code" | "cell";

/** The rows and columns a cell can ask for beside itself; the cell is left and opened again round them. */
const LINES = ["table.insert-row-below", "table.insert-row-above", "table.insert-column-right", "table.insert-column-left"];
/** What sets the words of a cell: a cell has no styles of its own to choose from. */
const IN_CELL: ReadonlySet<string> = new Set(["slash.bullets", "slash.numbers", "slash.plain"]);

const lineItems = (): SlashItem[] =>
  LINES.map((id) => {
    const command = commandOf(id);
    return { id, group: "Table", label: command.label, ...(command.icon ? { icon: command.icon } : {}), keywords: ["add", "table"], inText: false, run: (ctx) => command.run(ctx) };
  });

/** Everything the list can offer for this editor, in its order: only things to put on the slide in a box for code, and only what a cell can hold in a cell. */
export function slashItems(context: CommandContext, place: SlashPlace = "words"): SlashItem[] {
  if (place === "code") return slashItems(context).filter((item) => !item.inText);
  if (place === "cell") return [...slashItems(context).filter((item) => IN_CELL.has(item.id) || IN_TEXT.has(item.id)), ...lineItems()];
  return [...textItems(context), ...paletteItems(context).filter((item) => THINGS.has(item.group) && item.id !== "palette.text-box").map(thing)];
}

/** Whether every word typed begins a word of the entry: looser guesses would take the Enter of somebody who is only writing. */
function begins(query: string, item: SlashItem): boolean {
  const words = `${item.label} ${item.keywords.join(" ")}`.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((typed) => words.some((word) => word.startsWith(typed)));
}

/** The rows for what is typed: all in their order at first (the single shapes and lines only once looked for), then the best first. */
export function slashRows(items: readonly SlashItem[], query: string): SlashItem[] {
  if (query === "") return items.filter((item) => item.group !== "Shapes & lines" || item.shape === "rect" || item.shape === "ellipse" || item.id === "palette.arrow:straight");
  return rank(query, items.filter((item) => begins(query, item))).slice(0, MOST);
}
