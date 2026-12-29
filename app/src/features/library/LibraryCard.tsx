import { memo } from "react";

import { relativeTime } from "../../lib/dates";
import type { NoteStats } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { RowMore } from "../../ui/RowMore";
import { useListState } from "../../ui/useListKeys";
import { readable, startOf } from "../workspace/names";
import type { Row } from "./filters";
import { KindTile } from "./kind-tile";
import { AgentStar, Glyph, Marked, TagChips, fullDate } from "./parts";

export interface CardProps {
  row: Row;
  stats: NoteStats | undefined;
  /** A full-text snippet to show instead of the excerpt. */
  snippet: string | null;
  words: readonly string[];
  tagColors: Record<string, string>;
  /** An agent's writing in it waits to be edited or accepted. */
  marked: boolean;
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** One note as a card: icon and title, first lines, tags, and where and when. */
export const LibraryCard = memo(function LibraryCard({ row, stats, snippet, words, tagColors, marked }: CardProps) {
  const keys = useRowList()!.keys;
  const { current, picked } = useRowState(row.path);
  const open = useListState(keys, (s) => s.peek === row.path);
  const text = snippet ? readable(snippet, true) : startOf(row.note);
  const backlinks = stats?.backlinks ?? 0;
  const boards = stats?.boards ?? 0;
  return (
    <div
      id={keys.domId(row.path)}
      data-row={row.path}
      data-flip={row.path}
      data-ahead={row.path}
      role="row"
      aria-selected={picked}
      aria-current={open ? "true" : undefined}
      // Said here, not pointed to: a card out of sight is not drawn, and would have no name.
      aria-label={row.note.title || "Untitled"}
      data-current={current ? "" : undefined}
      data-open={open ? "" : undefined}
      draggable
      className={`ui-own-row kasten-library-item group relative flex min-h-[176px] cursor-pointer select-none [contain-intrinsic-block-size:auto_176px] [content-visibility:auto] flex-col rounded-xl border bg-raised p-4 text-left shadow-card transition ease-standard motion-reduce:transition-none ${
        picked ? "border-accent/60 ring-1 ring-accent/40" : "border-line hover:border-line-hover hover:shadow-hover"
      }`}
    >
      <span role="gridcell" className="ui-card-more absolute right-2.5 top-[15px]">
        <RowMore id={row.path} title={row.title} />
      </span>
      <span role="gridcell" data-pick="" className="absolute right-1.5 top-[11px] grid size-8 place-items-center">
        <span
          role="checkbox"
          aria-checked={picked}
          aria-label={`Pick ${row.title}`}
          className={`kasten-library-check grid size-[18px] place-items-center rounded-[5px] border ${picked ? "border-accent bg-accent text-on-accent" : "border-muted/45 bg-raised text-transparent hover:border-accent"}`}
        >
          <Glyph name="tick" className="size-3" />
        </span>
      </span>

      <div role="gridcell" className="flex flex-1 flex-col">
      <div className="flex items-start gap-2 pr-6">
        <span className="-mt-[2px]">
          <KindTile kind={row.note.kind} icon={row.icon} />
        </span>
        <h3 className="line-clamp-2 min-w-0 break-words text-14 font-semibold leading-[22px] text-ink">
          <Marked text={row.title} words={words} />
        </h3>
        {marked && (
          // Taller than a line of the name: the text under it stays where it is on every card.
          <span className="-mb-1 mt-0.5">
            <AgentStar />
          </span>
        )}
        <HiddenMark path={row.path} className="mt-1" />
      </div>

      {text && (
        <p className={`mt-2 line-clamp-4 break-words text-13 leading-[1.55] ${snippet ? "text-ink/75" : "text-muted"}`}>
          <Marked text={text} words={words} />
        </p>
      )}

      {row.note.tags.length > 0 && (
        <div className="mt-3">
          <TagChips tags={row.note.tags} colors={tagColors} />
        </div>
      )}

      <div className="mt-auto flex items-center gap-1.5 pt-3 text-12 text-muted">
        <span className="truncate">{row.placeLabel}</span>
        <span aria-hidden="true">·</span>
        <time className="shrink-0" title={`Updated ${fullDate(row.updated)}`}>
          {relativeTime(row.updated)}
        </time>
        <span className="ml-auto flex shrink-0 items-center gap-2.5 pl-2">
          {backlinks > 0 && (
            <span className="flex items-center gap-1" title={`${plural(backlinks, "backlink")}`} aria-label={plural(backlinks, "backlink")}>
              <Glyph name="link" className="size-3.5" />
              {backlinks}
            </span>
          )}
          {boards > 0 && (
            <span className="flex items-center gap-1" title={`On ${plural(boards, "board")}`} aria-label={`On ${plural(boards, "board")}`}>
              <Icon name="board" className="size-3.5" />
              {boards}
            </span>
          )}
        </span>
      </div>
      </div>
    </div>
  );
});
