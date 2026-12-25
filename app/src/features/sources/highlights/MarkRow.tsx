// One highlight in the Highlights view: its colour as a thin line at the
// left, the quote to read, its comment under it, and small facts at the
// right: where it is, its card, its tags. In a long list the quote is cut to
// two lines, so that every row has one height and only those in view are drawn.

import { memo } from "react";

import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { COLOR_NAMES } from "../colors";
import { makeCards, openCard } from "./mark-actions";
import { pageWords, type Mark } from "./marks";

import "./rows.css";

/** The height of a row in a long list, as rows.css draws it. */
export const TIGHT_ROW = 84;

interface Props {
  mark: Mark;
  /** Names its PDF or page, in a list of many. */
  showTitle?: boolean;
  tight: boolean;
  onMore(id: string, button: HTMLElement): void;
}

export const MarkRow = memo(function MarkRow({ mark: m, showTitle, tight, onMore }: Props) {
  const page = pageWords(m);
  const name = m.text.length > 60 ? `${m.text.slice(0, 60).trimEnd()}…` : m.text;
  const [tag, ...more] = m.tags;
  return (
    <Row
      id={m.id}
      title={name}
      className={`kasten-hls-row${tight ? " is-tight" : ""}`}
      draggable
      mark={
        <span className={`kasten-hls-ink is-${m.color}`}>
          <span className="sr-only">{COLOR_NAMES[m.color]}</span>
        </span>
      }
      detail={m.comment ?? undefined}
      facts={[
        ...(tag ? [<span key="tag">{more.length > 0 ? `#${tag} +${more.length}` : `#${tag}`}</span>] : []),
        ...(showTitle ? [<span key="title">{m.title}</span>] : []),
        ...(m.card
          ? [
              <button key="card" type="button" className="kasten-hls-card" title="Open its card" onClick={(event) => openCard(m, event)}>
                <Icon name="card" className="size-3.5" />
                Card
              </button>,
            ]
          : []),
        <span key="page">{page ?? (showTitle ? "Saved page" : "")}</span>,
      ]}
      actions={
        <>
          {!m.card && <IconButton icon="card" size="sm" label="Make card" onClick={() => void makeCards([m])} />}
          <IconButton icon="more" size="sm" label="More" aria-haspopup="menu" onClick={(event) => onMore(m.id, event.currentTarget)} />
        </>
      }
    >
      <q className="kasten-hls-quote">{m.text}</q>
    </Row>
  );
});
