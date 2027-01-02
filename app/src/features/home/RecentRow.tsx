// One row of Home's recent list: a small icon for the kind of thing, its
// title, the project it is in and when it was opened or changed last, which
// is what the list is sorted by. Every row is the same height, whatever the
// title, so the list never jumps.

import { memo, useMemo } from "react";

import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { useDelayed } from "../../ui/useDelayed";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../hidden-from-ai/store";
import type { ItemType } from "./recent-choice";
import type { HomeItem } from "./recent-items";
import { ago, agoLong } from "./when";

const KIND: Record<ItemType, string> = { page: "Page", card: "Card", board: "Whiteboard", deck: "Deck", diagram: "Diagram", capture: "Capture" };

/** `two`: in the grid, what else there is to say stands under the title. */
export const RecentRow = memo(function RecentRow({ item, project, two = false }: { item: HomeItem; project: string | null; two?: boolean }) {
  const kind = KIND[item.type];
  const hidden = useHiddenFromAi(item.path);
  const time = (
    <time key="time" title={`${item.opened ? "Opened" : "Changed"} ${agoLong(item.at)}`}>
      {ago(item.at)}
    </time>
  );
  const mark = useMemo(
    () => (
      <span title={kind}>
        <IconOrEmoji icon={item.icon} />
        <span className="sr-only">{kind}</span>
      </span>
    ),
    [item.icon, kind],
  );
  if (two) {
    return (
      <Row
        id={item.path}
        title={item.title}
        mark={mark}
        detail={
          <>
            <HiddenMark path={item.path} />
            {project && `${project}, `}
            {time}
          </>
        }
      />
    );
  }
  return <Row id={item.path} title={item.title} mark={mark} facts={[...(hidden ? [<HiddenMark key="hidden" path={item.path} />] : []), ...(project ? [<span key="project">{project}</span>] : []), time]} />;
});

/** Rows that hold their places while the vault is read. They show only once that takes a moment (recent.css). */
export function SkeletonRows({ rows }: { rows: number }) {
  const late = useDelayed(true);
  return (
    <div className="kasten-home-waiting" data-late={late} role="status" aria-busy="true" aria-label="Reading the vault">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="kasten-home-row is-skeleton" aria-hidden="true">
          <span className="kasten-home-bone is-icon" />
          <span className="kasten-home-bone is-title" />
          <span className="kasten-home-bone is-time" />
        </span>
      ))}
    </div>
  );
}
