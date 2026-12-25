// The groups of a review as one list with the shared list keys: Enter opens,
// → opens beside, Space keeps a row in the note or leaves it out. A long group
// folds behind "and N more", and a group's own box takes all of its rows.

import { memo, useMemo, useState, type ReactNode } from "react";

import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { useListKeys } from "../../ui/useListKeys";
import { openAs } from "../../shell/open-menu/target";
import { useOpenMenu } from "../../shell/open-menu/store";
import { isPagePath } from "../../lib/vault/note-name";
import { usePeek } from "../peek/store";
import { howFrom, useWorkspace } from "../workspace/store";
import { keepRows, useHeld } from "./held";
import { projectReviewPlace } from "./place";
import { markReviewed } from "./project/pieces";
import { refOfSummary } from "./project/refs";
import type { GroupId, ReviewGroup, ReviewRow } from "./rows";

/** Rows a group shows before "and N more". */
export const ROWS_SHOWN = 8;
/** Pages of an agent named in its row. */
const PAGES_SHOWN = 5;
const MORE = "more:";

interface ReviewListProps {
  label: string;
  /** Where the choices are held (held.ts). */
  held: string;
  groups: readonly ReviewGroup[];
  /** Its keys work as soon as the review is open. */
  main?: boolean;
  onSeeChange(row: ReviewRow): void;
  /** Buttons in a group's header. */
  asides?: Partial<Record<GroupId, ReactNode>>;
}

export const ReviewList = memo(function ReviewList({ label, held, groups, main, onSeeChange, asides }: ReviewListProps) {
  const out = useHeld(held, (h) => h.out);
  const left = useMemo(() => new Set(out), [out]);
  const [whole, setWhole] = useState<readonly GroupId[]>([]);
  const [beside, setBeside] = useState<string | null>(null);
  const besidePath = usePeek((s) => s.peek?.path ?? null);

  const byId = useMemo(() => new Map(groups.flatMap((g) => g.rows.map((r) => [r.id, r] as const))), [groups]);
  const shown = useMemo(
    () =>
      groups.map((g) => {
        // One row more than fits is shown: "and 1 more" would take its place.
        const all = whole.includes(g.id) || g.rows.length <= ROWS_SHOWN + 1;
        const ids = (all ? g.rows : g.rows.slice(0, ROWS_SHOWN)).map((r) => r.id);
        return { id: `group:${g.id}`, group: g, ids, more: all ? 0 : g.rows.length - ROWS_SHOWN, items: all ? ids : [...ids, MORE + g.id] };
      }),
    [groups, whole],
  );
  const pageOf = (id: string): string | null => {
    const opens = byId.get(id)?.opens;
    return typeof opens === "string" && isPagePath(opens) ? opens : null;
  };

  const keys = useListKeys({
    rows: shown,
    main,
    peek: beside !== null && pageOf(beside) === besidePath ? beside : null,
    onPeek(id) {
      const path = id === null ? null : pageOf(id);
      setBeside(path === null ? null : id);
      if (path === null) usePeek.getState().close();
      else usePeek.getState().open(path, "side");
    },
    onOpen(id, event) {
      if (id.startsWith(MORE)) return setWhole((open) => [...open, id.slice(MORE.length) as GroupId]);
      const row = byId.get(id);
      if (row) openAs(row.opens, howFrom(event));
    },
    onTick(ids) {
      const rows = ids.filter((id) => byId.has(id));
      keepRows(held, rows, rows.some((id) => left.has(id)));
    },
    onMenu(id, at) {
      const row = byId.get(id);
      if (row) useOpenMenu.getState().show(at.x, at.y, row.opens);
    },
    textOf: (id) => byId.get(id)?.title ?? "",
  });

  return (
    <RowList label={label} keys={keys} className="kasten-review-list">
      {shown.map(({ id, group, ids, more }) => {
        const gone = group.rows.filter((r) => left.has(r.id)).length;
        const line = (rowId: string) => <ReviewLine key={rowId} row={byId.get(rowId)!} kept={!left.has(rowId)} held={held} onSeeChange={onSeeChange} />;
        return (
          <RowGroup
            key={id}
            id={id}
            name={group.name}
            count={countOf(group)}
            mark={
              <KeepBox
                state={gone === 0 ? "true" : gone === group.rows.length ? "false" : "mixed"}
                label={`Keep all of ${group.name} in the note`}
                onPress={() =>
                  keepRows(
                    held,
                    group.rows.map((r) => r.id),
                    gone > 0,
                  )
                }
              />
            }
            actions={asides?.[group.id]}
          >
            {/* Rows with a second line are higher, and never many. */}
            {group.rows.some((r) => r.detail || r.source.is === "agent") ? ids.map(line) : <RowWindow ids={ids}>{line}</RowWindow>}
            {more > 0 && <Row id={MORE + group.id} title={`and ${more.toLocaleString()} more`} className="kasten-review-more" />}
          </RowGroup>
        );
      })}
    </RowList>
  );
});

/** How many the group stands for: the Inbox is one row for all its cards. */
const countOf = ({ rows }: ReviewGroup): number => (rows[0]?.source.is === "inbox" ? rows[0].source.count : rows.length);

/** Whether a row goes into the note. In a row the list's Space does the same, so Tab stops only at a group's box. */
function KeepBox({ state, label, onPress, row = false }: { state: "true" | "false" | "mixed"; label: string; onPress(): void; row?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={state} aria-label={label} title={state === "true" ? "Leave out of the note" : "Keep in the note"} tabIndex={row ? -1 : undefined} className="kasten-review-keep" onClick={onPress}>
      <Icon name={state === "mixed" ? "minus" : "check"} className="size-3" strokeWidth={3} />
    </button>
  );
}

const ReviewLine = memo(function ReviewLine({ row, kept, held, onSeeChange }: { row: ReviewRow; kept: boolean; held: string; onSeeChange(row: ReviewRow): void }) {
  const { source } = row;
  return (
    <Row
      id={row.id}
      title={row.title}
      facts={row.facts.map((fact, i) => (
        <span key={i}>{fact}</span>
      ))}
      detail={source.is === "agent" && source.pages.length > 0 ? <AgentPages pages={source.pages} /> : row.detail}
      className={kept ? "" : "is-left-out"}
      mark={
        <span className="kasten-review-mark">
          <KeepBox row state={kept ? "true" : "false"} label={`Keep ${row.title} in the note`} onPress={() => keepRows(held, [row.id], !kept)} />
          <IconOrEmoji icon={row.icon} />
        </span>
      }
      actions={
        row.commit !== null ? (
          <IconButton icon="history" size="sm" label={`See the change to ${row.title}`} title="See the change" onClick={() => onSeeChange(row)} />
        ) : source.is === "project" ? (
          <IconButton icon="calendar-check" size="sm" label={`Review what changed in ${row.title}`} title="Review what changed" onClick={() => useWorkspace.getState().go(projectReviewPlace(source.project.folder))} />
        ) : source.is === "review" ? (
          <Button size="sm" aria-label={`Mark ${row.title} reviewed`} onClick={() => void markReviewed(refOfSummary(source.project))}>
            Reviewed
          </Button>
        ) : source.is === "inbox" ? (
          <Button size="sm" onClick={() => useWorkspace.getState().go({ view: "inbox", path: "triage" })}>
            Triage
          </Button>
        ) : undefined
      }
    />
  );
});

/** What an agent wrote or changed, each page a link of its own. */
function AgentPages({ pages }: { pages: readonly { path: string; title: string }[] }) {
  return (
    <>
      {pages.slice(0, PAGES_SHOWN).map((page, i) => (
        <span key={page.path}>
          {i > 0 && ", "}
          <button type="button" className="kasten-review-page" onClick={(event) => openAs(page.path, howFrom(event))}>
            {page.title}
          </button>
        </span>
      ))}
      {pages.length > PAGES_SHOWN && ` and ${pages.length - PAGES_SHOWN} more`}
    </>
  );
}
