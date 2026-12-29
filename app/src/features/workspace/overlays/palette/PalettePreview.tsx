// The start of the chosen page, beside the list. It waits until a row has
// been rested on, is drawn at low priority, and never holds up a key.

import { startTransition, useEffect, useState } from "react";

import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Markdown } from "../../../chat/markdown/Markdown";
import { splitFrontmatter } from "../../../pages/markdown/frontmatter";
import { useWorkspace } from "../../store";
import type { PaletteRow } from "./types";
import { isPagePath } from "../../../../lib/vault/note-name";

const REST_MS = 120;
/** More than fits the box is not read into elements. */
const MOST_LINES = 40;
const MOST_CHARS = 2400;

/** `> [!info] Title`: a callout, which here is a quote under its title. */
const CALLOUT = /^(\s*(?:>\s*)+)\[!\w+\][+-]?[ \t]*(.*)$/gm;

/** The start of a block of its own: a heading, list, quote, table, fence, formula or HTML. */
const BLOCK = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||`{3}|~{3}|\$\$|<|$)/;
/** What a line after it never goes on: a heading, a table's row, HTML, and a line that says it ends there. */
const ENDS = /^\s*(?:#{1,6}\s|\||<|$)|(?: {2}|\\)$/;

/** Lines broken in the file within one paragraph, joined as a page shows them. */
function joined(lines: readonly string[]): string[] {
  const out: string[] = [];
  let code = false;
  for (const line of lines) {
    const fence = /^\s*(?:`{3}|~{3}|\$\$)/.test(line);
    const last = out.at(-1);
    if (!code && last !== undefined && !BLOCK.test(line) && !ENDS.test(last) && !/^\s*(?:`{3}|~{3}|\$\$)/.test(last)) out[out.length - 1] = `${last} ${line.trim()}`;
    else out.push(line);
    if (fence) code = !code;
  }
  return out;
}

/** The first lines of a page, without its properties. */
export function startOf(file: string): string {
  const lines = splitFrontmatter(file).body.trimStart().slice(0, MOST_CHARS).split("\n");
  return joined(lines.slice(0, MOST_LINES))
    .join("\n")
    .replace(CALLOUT, (_all, quote: string, title: string) => (title ? `${quote}**${title}**` : quote))
    .trimEnd();
}

const nothing = () => {};

export default function PalettePreview({ row }: { row: PaletteRow | undefined }) {
  const [shown, setShown] = useState<{ row: PaletteRow; text: string | null } | null>(null);

  useEffect(() => {
    let gone = false;
    const show = (text: string | null) => {
      if (!gone) startTransition(() => setShown(row ? { row, text } : null));
    };
    const timer = setTimeout(() => {
      const { client } = useWorkspace.getState();
      if (!client || !row?.path || !isPagePath(row.path)) return show(null);
      client.read(row.path).then(
        (note) => show(startOf(note.text)),
        // A page that cannot be read has its name and no text here; opening it says why.
        () => show(null),
      );
    }, REST_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [row]);

  return (
    // The same page is a key away: nothing in here is to be reached or read out.
    <div className="kasten-palette-preview" aria-hidden="true" inert>
      {shown && (
        <>
          <div className="kasten-palette-preview-name">
            <IconOrEmoji icon={shown.row.icon} />
            <span>{shown.row.label}</span>
          </div>
          {shown.row.detail && shown.text === null && <p className="kasten-palette-preview-detail">{shown.row.detail}</p>}
          {shown.text && <Markdown text={shown.text} onOpenTitle={nothing} />}
        </>
      )}
    </div>
  );
}
