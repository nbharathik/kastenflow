// The browser preview's stickies that become notes and back, and its board
// templates, as the core has them (engine/board_notes.rs, board/templates.rs).

import type { Canvas } from "./memory-extras";

type Item = Record<string, unknown>;

const FILES = import.meta.glob<string>("../../../../../crates/kasten-core/defaults/boards/*.canvas", { query: "?raw", import: "default", eager: true });

/** The app's own templates in the order they are offered, by name. */
export const SHIPPED: Record<string, string> = Object.fromEntries(
  ["sections", "weekly-plan", "timeline", "retrospective", "swot"].map((name) => [name, FILES[`../../../../../crates/kasten-core/defaults/boards/${name}.canvas`]!]),
);

const LONGEST_TITLE = 80;

/** A first line without the signs of a heading, a quote, a list or a to-do, whether anything but a heading's sign was taken, and whether it is done. */
function plainLine(line: string): { plain: string; cut: boolean; done: boolean } {
  let [plain, cut, done] = [line.trim(), false, false];
  for (;;) {
    const sign = /^(#{1,6}|[>\-*+]|\[[ xX]\]) +/.exec(plain);
    if (!sign) return { plain, cut, done };
    if (!sign[1]!.startsWith("#")) cut = true;
    if (/^\[[xX]/.test(sign[1]!)) done = true;
    plain = plain.slice(sign[0].length);
  }
}

/** A sticky's words as a note: its title and its text. */
export function asNote(text: string, todo: boolean): { title: string; body: string } {
  const [first = "", ...others] = text.trim().split("\n");
  const rest = others.join("\n").replace(/^[\n\r]+|[\n\r]+$/g, "");
  const { plain, cut, done } = plainLine(first);
  const named = plain.replace(/[[\]|]/g, "");
  let title = [...named].slice(0, LONGEST_TITLE).join("");
  if (title.length < named.length && title.lastIndexOf(" ") > LONGEST_TITLE / 2) title = title.slice(0, title.lastIndexOf(" "));
  title = title.trim() || "Untitled";
  const body = todo ? `- [${done ? "x" : " "}] ${plain}\n\n${rest}` : title === plain && !cut ? rest : `${first}\n\n${rest}`;
  return { title, body: `${body.trimEnd()}\n` };
}

/** The words of a note on a sticky. */
export function asSticky(title: string, text: string): string {
  const body = text.trim();
  const first = body.split("\n")[0]!.trim();
  if (!body) return title;
  if (first === `# ${title}`) return body;
  if (first === `- [ ] ${title}`) return body.slice("- [ ] ".length);
  if (plainLine(first).plain === title) return body;
  return `${title}\n\n${body}`;
}

/** `node` as a thing of another type, all else kept. */
export function turnedInto(node: Item, fields: Item): Item {
  const { text: _text, file: _file, subpath: _subpath, ...rest } = node;
  return { ...rest, ...fields };
}

const LOOKS = ["cardSize", "shape", "draw"] as const;

/** A node with what `x-kasten` says of its look under its own `x-kasten`. */
export function withExtras(canvas: Canvas, node: Item): Item {
  const all = (canvas["x-kasten"] ?? {}) as Record<string, Item | undefined>;
  const said = Object.fromEntries(LOOKS.flatMap((key) => (all[key]?.[String(node.id)] === undefined ? [] : [[key, all[key]![String(node.id)]]])));
  return Object.keys(said).length > 0 ? { ...node, "x-kasten": said } : { ...node };
}

/** Puts each node in the place of the one with its id, with its own look. */
export function swap(canvas: Canvas, nodes: readonly Item[]): void {
  const all = (canvas["x-kasten"] ??= {}) as Record<string, Item | undefined>;
  for (const { "x-kasten": said, ...node } of nodes) {
    const at = canvas.nodes.findIndex((old) => old.id === node.id);
    if (at < 0) throw new Error(`No node ${String(node.id)} on this board`);
    canvas.nodes[at] = node;
    for (const key of LOOKS) {
      delete all[key]?.[String(node.id)];
      const value = (said as Item | undefined)?.[key];
      if (value !== undefined) (all[key] ??= {})[String(node.id)] = value;
    }
  }
}
