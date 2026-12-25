// The gallery of projects. It draws every card and leaves the off-screen ones
// to the browser (`content-visibility`). One tab stop and the arrow keys serve
// all of them. The list is in HubList.tsx.

import { useMemo } from "react";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import type { CardActions } from "./CardParts";
import { columnsFor } from "./hub-keys";
import { ProjectCard } from "./ProjectCard";
import { useCardNav, type NavActions } from "./use-card-nav";

interface Props {
  shown: readonly ProjectSummary[];
  /** When the summaries were read. */
  now: number;
  /** Project folders that are pinned. */
  pinned: ReadonlySet<string>;
  cardActions: CardActions;
  navActions: NavActions;
}

export function Gallery({ shown, now, pinned, cardActions, navActions }: Props) {
  const order = useMemo(() => shown.map((s) => s.folder), [shown]);
  const nav = useCardNav({
    order,
    columns: () => {
      const el = nav.root.current;
      return el ? columnsFor(getComputedStyle(el).gridTemplateColumns, el.clientWidth) : 1;
    },
    rows: 2,
    actions: navActions,
  });
  return (
    <ul ref={nav.root} role="list" aria-label="Project gallery" className="kasten-hub-grid" {...nav.rootProps}>
      {shown.map((s) => (
        <ProjectCard key={s.path} s={s} now={now} pinned={pinned.has(s.folder)} tab={s.folder === nav.active} actions={cardActions} />
      ))}
    </ul>
  );
}

/** Holding places while the first answer comes, so the page does not jump when it arrives. */
export function Skeleton() {
  return (
    <ul className="kasten-hub-grid" aria-busy="true" aria-label="Loading the projects">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="kasten-hub-card is-skeleton" aria-hidden="true">
          <span className="kasten-hub-bone is-title" />
          <span className="kasten-hub-bone is-line" />
          <span className="kasten-hub-bone is-line" />
          <span className="kasten-hub-bone is-bar" />
        </li>
      ))}
    </ul>
  );
}
