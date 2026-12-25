// The gallery of projects. It draws every card and leaves the off-screen ones
// to the browser (`content-visibility`). One tab stop and the arrow keys serve
// all of them, and they are picked and acted on as the rows of the list are
// (HubList.tsx).

import { useMemo, useRef, useState } from "react";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import type { CardActions } from "./CardParts";
import { askToTrash } from "../trash/request";
import { togglePin } from "./hub-actions";
import { columnsFor } from "./hub-keys";
import { HubMenus, type Asked } from "./HubMenus";
import { PickedBar, TrashMany } from "./PickedProjects";
import { ProjectCard } from "./ProjectCard";
import { useCardNav, type NavActions } from "./use-card-nav";
import { useCardPicks, type CardAct } from "./use-card-picks";

/** Rows a Page key skips. */
const PAGE_ROWS = 2;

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
  const box = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [trashing, setTrashing] = useState<ProjectSummary[] | null>(null);
  const columns = () => {
    const el = nav.root.current;
    return el ? columnsFor(getComputedStyle(el).gridTemplateColumns, el.clientWidth) : 1;
  };
  const nav = useCardNav({ order, columns, rows: PAGE_ROWS, actions: navActions });

  const act = (kind: CardAct, folders: readonly string[]) => {
    const projects = shown.filter((s) => folders.includes(s.folder));
    if (projects.length === 0) return;
    if (kind === "trash") {
      // One is asked about where a project always is; several in one question.
      if (projects.length === 1) askToTrash(projects[0]!.path);
      else setTrashing(projects);
      return;
    }
    // The menu opens at the bar while some are picked, else at the card.
    const bar = box.current?.querySelector(".ui-pickbar")?.getBoundingClientRect();
    const hit = [...(nav.root.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])].find((el) => el.dataset.card === folders[0]);
    const card = hit?.getBoundingClientRect();
    setAsked({ kind, projects, x: bar ? bar.left : (card?.left ?? 0) + 24, y: bar ? bar.top : (card?.top ?? 0) + 40 });
  };
  const picks = useCardPicks({ order, columns, rows: PAGE_ROWS, focus: nav.focusCard, act, pin: togglePin });
  const picked = [...picks.picked];
  return (
    <div ref={box}>
      <ul
        ref={nav.root}
        role="list"
        aria-label="Project gallery"
        className="kasten-hub-grid"
        data-picking={picked.length > 0 || undefined}
        onFocus={nav.rootProps.onFocus}
        onKeyDown={(event) => {
          if (!picks.onKey(event)) nav.rootProps.onKeyDown(event);
        }}
      >
        {shown.map((s) => (
          <ProjectCard key={s.path} s={s} now={now} pinned={pinned.has(s.folder)} tab={s.folder === nav.active} actions={cardActions} picked={picks.picked.has(s.folder)} onPick={picks.pick} />
        ))}
      </ul>
      <PickedBar count={picked.length} total={order.length} onPickAll={picks.all} onClear={picks.clear} onAsk={(kind) => act(kind, picked)} onPin={() => picked.forEach(togglePin)} onTrash={() => act("trash", picked)} />
      {asked && <HubMenus asked={asked} onAsk={setAsked} onClose={() => setAsked(null)} />}
      {trashing && <TrashMany projects={trashing} onClose={() => setTrashing(null)} onDone={picks.clear} />}
    </div>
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
