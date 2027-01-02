// One page in a gallery: its cover or its first lines where the view shows
// them, its title with its icon, and the properties the view shows, a quiet
// line each. The card is one of the list's rows, so the keys, the picks and
// the menu are the list's.

import { memo, type CSSProperties } from "react";

import { isDoneIn } from "../../../../lib/done";
import type { NoteMeta } from "../../../../lib/vault/types";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { tipIfCut, useRowState } from "../../../../ui/Row";
import { useListState, type ListKeys } from "../../../../ui/useListKeys";
import { iconOf, startOf, titleOf } from "../../../workspace/names";
import { useParentTitle } from "../../sub-items";
import { useCover } from "../cover";
import { PageMore } from "../list/PageRow";
import type { RowApi } from "../list/use-page-list";
import type { CardPreview, ShownDef } from "../shown";
import { hasValue, ValueText } from "../value-text";
import type { CardShape } from "./sizes";

interface Props {
  note: NoteMeta;
  defs: readonly ShownDef[];
  api: RowApi;
  keys: ListKeys;
  preview: CardPreview;
  shape: CardShape;
}

export const PageCard = memo(function PageCard({ note, defs, api, keys, preview, shape }: Props) {
  const { path } = note;
  const { current, picked } = useRowState(path);
  const open = useListState(keys, (s) => s.peek === path);
  const parent = useParentTitle(note);
  const title = titleOf(note);
  const cover = useCover(note, preview === "cover" && shape.top > 0);
  return (
    <div
      id={keys.domId(path)}
      data-row={path}
      data-card=""
      data-flip={path}
      role="row"
      aria-selected={picked}
      aria-current={open ? "true" : undefined}
      data-current={current ? "" : undefined}
      data-picked={picked ? "" : undefined}
      data-open={open ? "" : undefined}
      data-done={isDoneIn(note.props) ? "" : undefined}
      draggable
      style={{ "--name-top": `${shape.top}px` } as CSSProperties}
      className="kasten-page-card"
      onPointerEnter={tipIfCut}
    >
      <span role="gridcell" className="kasten-page-card-pick" data-pick="">
        <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
          <Icon name="check" className="size-3" strokeWidth={3} />
        </span>
      </span>
      <span role="gridcell" className="kasten-page-card-main">
        {preview === "cover" && shape.top > 0 && (
          // Beside cards with a picture, one without keeps the room, so that the names stand in one line.
          <span aria-hidden="true" className="kasten-page-card-cover" style={{ height: shape.top, background: cover ?? undefined }}>
            {!cover && <IconOrEmoji icon={iconOf(note)} />}
          </span>
        )}
        {preview === "text" && (
          <span className="kasten-page-card-text" style={{ height: shape.top }}>
            <span style={{ WebkitLineClamp: shape.lines }}>{startOf(note)}</span>
          </span>
        )}
        <span className="kasten-page-card-body">
          <span className="kasten-page-card-title" data-cuts="">
            <span className="ui-card-name">
              <span className="kasten-page-card-icon">
                <IconOrEmoji icon={iconOf(note)} />
              </span>
              {title}
            </span>
          </span>
          {parent && (
            <span className="kasten-value" title={`A sub-item of ${parent}`}>
              <span aria-hidden="true">↳ </span>
              <span className="sr-only">Sub-item of </span>
              {parent}
            </span>
          )}
          {defs
            .filter((def) => hasValue(note, def))
            .map((def) => (
              <ValueText key={def.key} note={note} def={def} />
            ))}
        </span>
      </span>
      <span role="gridcell" className="ui-card-more kasten-page-card-actions">
        <PageMore path={path} title={title} api={api} />
      </span>
    </div>
  );
});
