// A page on the board: its title, and under it a quiet line for each property
// the view shows. Its cover or first words stand there only where the view
// says so, and its colour is a thin edge. The card is one of the list's rows,
// so the keys, the picks and the menu are the list's. Memoised: it redraws
// only when its page, the properties or its own part of the list's state change.

import { memo, type CSSProperties } from "react";

import { isDoneIn } from "../../../../lib/done";
import type { NoteMeta, PropDef } from "../../../../lib/vault/types";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { tipIfCut, useRowState } from "../../../../ui/Row";
import { useListState } from "../../../../ui/useListKeys";
import { iconOf, startOf, titleOf } from "../../../workspace/names";
import { ParentChip } from "../../sub-items";
import { useCover } from "../cover";
import { PageActionsButtons } from "../list/PageRow";
import type { CardPreview, ShownDef } from "../shown";
import { hasValue, ValueText } from "../value-text";
import { useBoard } from "./context";
import { isLate, toneOf } from "./values";

export interface CardLook {
  /** The properties it shows. */
  defs: readonly ShownDef[];
  preview: CardPreview;
  /** The select that colours it (the view's `color_by`), if any. */
  colorBy: PropDef | null;
  /** Today, YYYY-MM-DD, for deadlines gone by. */
  today: string;
}

export const Card = memo(function Card({ note, look: { defs, preview, colorBy, today } }: { note: NoteMeta; look: CardLook }) {
  const { keys, api } = useBoard();
  const { path } = note;
  const { current, picked } = useRowState(path);
  const open = useListState(keys, (s) => s.peek === path);
  const title = titleOf(note);
  const tone = toneOf(note, colorBy);
  const cover = useCover(note, preview === "cover");
  const words = preview === "text" && note.excerpt !== title ? startOf(note) : "";
  const shown = defs.filter((def) => hasValue(note, def));
  return (
    <div className="kasten-kanban-slot" data-flip={path}>
      <div
        id={keys.domId(path)}
        data-row={path}
        data-card={path}
        role="row"
        aria-label={title}
        aria-selected={picked}
        aria-current={open ? "true" : undefined}
        data-current={current ? "" : undefined}
        data-picked={picked ? "" : undefined}
        data-open={open ? "" : undefined}
        data-done={isDoneIn(note.props) ? "" : undefined}
        style={{ "--name-top": cover ? "58px" : "0px" } as CSSProperties}
        className="kasten-kanban-card"
        onPointerEnter={tipIfCut}
      >
        {tone && <span aria-hidden="true" className="kasten-kanban-edge" style={{ background: tone }} />}
        {cover && <span aria-hidden="true" className="kasten-kanban-cover" style={{ background: cover }} />}
        <span role="gridcell" className="kasten-kanban-body">
          <span className="kasten-kanban-title">
            {note.icon && (
              <span className="kasten-kanban-icon" aria-hidden="true">
                <IconOrEmoji icon={iconOf(note)} />
              </span>
            )}
            <span className="kasten-kanban-name ui-card-name" data-cuts="">
              {title}
            </span>
          </span>
          <ParentChip note={note} />
          {words && <span className="kasten-kanban-words">{words}</span>}
          {shown.length > 0 && (
            <span className="kasten-kanban-values">
              {shown.map((def) => (
                <span key={def.key} className="kasten-kanban-value" data-late={isLate(note, def, today) ? "" : undefined}>
                  <ValueText note={note} def={def} />
                </span>
              ))}
            </span>
          )}
        </span>
        <span role="gridcell" className="ui-card-more kasten-kanban-card-more">
          <PageActionsButtons path={path} title={title} api={api} />
        </span>
        <span role="gridcell" className="kasten-kanban-pick" data-pick="">
          <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
            <Icon name="check" className="size-3" strokeWidth={3} />
          </span>
        </span>
      </div>
    </div>
  );
});
