// One page in a list: its icon, its title, and the properties the view shows
// as quiet facts at the right, the dates last. What it says is worked out when
// it is drawn, so a long list costs only the rows in view.

import { memo } from "react";

import { isDoneIn } from "../../../../lib/done";
import type { NoteMeta } from "../../../../lib/vault/types";
import { IconButton } from "../../../../ui/Button";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Row } from "../../../../ui/Row";
import { iconOf, titleOf } from "../../../workspace/names";
import { useParentTitle } from "../../sub-items";
import type { ShownDef } from "../shown";
import { hasValue, ValueText } from "../value-text";
import type { RowApi } from "./use-page-list";

const isDay = ({ def }: ShownDef) => def === null || def.type === "date";

/** The row's own buttons, the same on a card. */
export function PageActionsButtons({ path, title, api }: { path: string; title: string; api: RowApi }) {
  return (
    <>
      <IconButton icon="peek-side" size="sm" label={`Open ${title} beside`} title="Open beside" data-beside="" onClick={() => api.beside(path)} />
      <IconButton
        icon="more"
        size="sm"
        label={`More for ${title}`}
        title="More"
        aria-haspopup="menu"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          api.menu(path, { x: box.left, y: box.bottom + 4 });
        }}
      />
    </>
  );
}

export const PageRow = memo(function PageRow({ note, defs, api }: { note: NoteMeta; defs: readonly ShownDef[]; api: RowApi }) {
  const parent = useParentTitle(note);
  const title = titleOf(note);
  const shown = defs.filter((def) => hasValue(note, def));
  const facts = [
    parent && (
      <span key="parent of" className="kasten-value" title={`A sub-item of ${parent}`}>
        <span aria-hidden="true">↳ </span>
        <span className="sr-only">Sub-item of </span>
        {parent}
      </span>
    ),
    ...[...shown.filter((def) => !isDay(def)), ...shown.filter(isDay)].map((def) => <ValueText key={def.key} note={note} def={def} />),
  ].filter(Boolean);
  return (
    <Row
      id={note.path}
      title={title}
      mark={<IconOrEmoji icon={iconOf(note)} />}
      facts={facts}
      done={isDoneIn(note.props)}
      draggable
      actions={<PageActionsButtons path={note.path} title={title} api={api} />}
    />
  );
});
