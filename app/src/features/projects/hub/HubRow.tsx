// A project as one row of the list: its icon and name, and quiet facts at the
// right. The next step goes first where there is little room, the day last.

import { memo } from "react";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { HiddenMark } from "../../hidden-from-ai/HiddenMark";
import { iconOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import { HealthMark } from "../state/StateChips";
import type { CardActions } from "./CardParts";
import { overdueOf, progressOf } from "./hub-model";
import { whenOf } from "./hub-groups";

interface Props {
  s: ProjectSummary;
  /** When the summaries were read, for "2 h ago". */
  now: number;
  today: string;
  /** The day the project page says it is due. */
  due: string | null;
  pinned: boolean;
  actions: CardActions;
}

/** "12 of 30" beside a thin bar. Its room is kept where there is nothing to count, so the bars stand under each other. */
function HowFar({ s }: { s: ProjectSummary }) {
  const { done, total, percent } = progressOf(s);
  if (total === 0) return <span className="kasten-hub-far" />;
  return (
    <span className="kasten-hub-far">
      <span className="kasten-hub-track" role="progressbar" aria-label="To-dos done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ transform: `scaleX(${percent / 100})` }} />
      </span>
      <span className="kasten-hub-far-text">
        {done} of {total}
      </span>
    </span>
  );
}

export const HubRow = memo(function HubRow({ s, now, today, due, pinned, actions }: Props) {
  const overdue = overdueOf(s);
  const when = whenOf(s, due, today, now);
  const next = s.nextAction && !s.nextAction.done ? s.nextAction : null;
  return (
    <Row
      id={s.folder}
      title={s.title}
      done={s.archived || s.status === "Done"}
      mark={<IconOrEmoji icon={iconOf({ icon: s.icon, kind: "project" })} />}
      facts={[
        next && (
          <button key="next" type="button" tabIndex={-1} className="kasten-hub-step" aria-label={`Next: ${next.title}`} title="Open the next step" onClick={(event) => useWorkspace.getState().openPath(next.path, howFrom(event))}>
            <Icon name="arrow-up-right" className="size-3.5" />
            {next.title}
          </button>
        ),
        overdue > 0 && (
          <span key="overdue" className="kasten-hub-late">
            {overdue} overdue
          </span>
        ),
        s.health && <HealthMark key="health" health={s.health} />,
        <HowFar key="far" s={s} />,
        <span key="when" className="kasten-hub-when" data-tone={when.tone} title={when.title}>
          {when.text}
        </span>,
      ]}
      actions={
        <IconButton
          icon="more"
          size="sm"
          label={`More for ${s.title}`}
          title="More"
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            actions.menu(s, { x: box.left, y: box.bottom + 4 }, event.currentTarget);
          }}
        />
      }
    >
      {s.title}
      {pinned && (
        <span role="img" aria-label="Pinned" title="Pinned" className="kasten-hub-row-pin">
          <Icon name="pin" className="size-3 rotate-45" />
        </span>
      )}
      <HiddenMark path={s.path} className="kasten-hub-row-pin" />
    </Row>
  );
});
