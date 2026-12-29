// What can be opened in a terminal's text, with Ctrl (Cmd on a Mac) and a
// click: web pages, in the way the window opens them everywhere, and pages of
// the vault by their path, beside the terminal.

import type { ILink, ILinkHandler, ILinkProvider, Terminal } from "@xterm/xterm";

import { isMac } from "../shortcuts/keymap";
import { openWeb } from "../../shell/web-links";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { cellsOf, lineAt, startOf, type Rows } from "./find";

export interface Target {
  start: number;
  text: string;
  /** Where it leads: a web address, or a page of the vault. */
  url?: string;
  path?: string;
}

const WEB = /https?:\/\/[^\s"'`<>\\^{|}\p{Cc}]+/giu;
/** Letters a path is made of, and a page's path at the start of a run of them: folders and a Markdown
 * file, no spaces. Each run is looked at once, so that a very long one takes no longer than it is. */
const RUN = /[\p{L}\p{N}._/-]+/gu;
const PATH = /^(?:[\p{L}\p{N}._-]+\/)+[\p{L}\p{N}._-]+\.(?:md|markdown)\b/iu;
/** A longer line has no links: it is data, not something to read. */
const LONGEST = 4000;

/** An address without the comma or bracket of the sentence it stands in. */
function trimmed(url: string): string {
  let text = url.replace(/[.,;:!?'"]+$/, "");
  while (/[)\]]$/.test(text)) {
    const [open, close] = text.endsWith(")") ? ["(", ")"] : ["[", "]"];
    if (text.split(open!).length >= text.split(close!).length) break;
    text = text.slice(0, -1).replace(/[.,;:!?'"]+$/, "");
  }
  return text;
}

/** What a line of text leads to. `known` says whether the vault has a page. */
export function targetsIn(line: string, known: (path: string) => boolean): Target[] {
  const web = [...line.matchAll(WEB)].map((m) => ({ start: m.index, text: trimmed(m[0]) }));
  const inWeb = (at: number) => web.some((w) => at >= w.start && at < w.start + w.text.length);
  const pages = [...line.matchAll(RUN)].flatMap((run) => {
    const lead = run[0].match(/^\/+/)?.[0].length ?? 0;
    const text = run[0].slice(lead).match(PATH)?.[0];
    const start = run.index + lead;
    if (!text || inWeb(start)) return [];
    const path = text.replace(/^\.\//, "");
    return known(path) ? [{ start, text, path }] : [];
  });
  return [...web.map((w) => ({ ...w, url: w.text })), ...pages];
}

const follows = (event: MouseEvent): boolean => (isMac() ? event.metaKey : event.ctrlKey);

function follow({ url, path }: Pick<Target, "url" | "path">, shift: boolean): void {
  if (path) useWorkspace.getState().openPath(path, "right");
  else if (url && /^https?:\/\//i.test(url)) openWeb(url, shift);
}

/** Says under the pointer what the link does. */
const hint = (host: HTMLElement, text: string) => () => (host.title = `${text}\n${isMac() ? "⌘" : "Ctrl"}+click to open`);
const noHint = (host: HTMLElement) => () => host.removeAttribute("title");

/** For links a program marks itself (OSC 8), whose words need not be their address. */
export const markedLinks = (host: HTMLElement): ILinkHandler => ({
  activate: (event, url) => {
    if (follows(event)) follow({ url }, event.shiftKey);
  },
  hover: (_event, url) => hint(host, url)(),
  leave: noHint(host),
  allowNonHttpProtocols: false,
});

/** The line that row `y` belongs to and the row it starts on; null for one too long to look for links in. */
export function shortLineAt(rows: Rows, y: number, cols: number): { first: number; line: ReturnType<typeof lineAt> } | null {
  const most = Math.ceil(LONGEST / cols);
  const first = startOf(rows, y, most);
  if (first === null) return null;
  const line = lineAt(rows, first, most);
  return line.text.length > LONGEST ? null : { first, line };
}

/** For addresses and paths that are only written out. */
export const writtenLinks = (term: Terminal, host: HTMLElement): ILinkProvider => ({
  provideLinks(y, answer) {
    const rows = term.buffer.active;
    const found = shortLineAt(rows, y - 1, term.cols);
    if (!found) return answer(undefined);
    const { first, line } = found;
    const targets = targetsIn(line.text, (path) => noteAt(useWorkspace.getState().notes, path) !== undefined);
    if (targets.length === 0) return answer(undefined);
    const cells = cellsOf(line.rows, term.cols);
    const spot = (cell: number) => ({ x: (cell % term.cols) + 1, y: first + Math.floor(cell / term.cols) + 1 });
    answer(
      targets.map(
        (target): ILink => ({
          text: target.text,
          range: { start: spot(cells[target.start] ?? 0), end: spot((cells[target.start + target.text.length] ?? 1) - 1) },
          activate: (event) => {
            if (follows(event)) follow(target, event.shiftKey);
          },
          hover: hint(host, target.url ?? target.path!),
          leave: noHint(host),
        }),
      ),
    );
  },
});
