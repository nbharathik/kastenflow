import { memo, useEffect, useRef, useState, type RefObject } from "react";

import { relativeTime } from "../../lib/dates";
import type { DiagramInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Row, tipIfCut, useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { RowMore } from "../../ui/RowMore";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { dragNotes } from "../workspace/drag";
import { usePrefs } from "../workspace/prefs";
import { DiagramImage } from "./DiagramImage";

interface TileProps {
  info: DiagramInfo;
  /** The name of its project, null outside projects. */
  project: string | null;
}

/** True once the element has come near the screen: a picture is read only for a card that is about to be seen. */
function useNear(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(element);
    return () => watch.disconnect();
  }, [near]);
  return [ref, near];
}

const pages = (n: number) => (n === 1 ? "1 page" : `${n} pages`);

/** What stays in sight beside its name. */
function Marks({ path }: { path: string }) {
  const starred = usePrefs((s) => s.favourites.includes(path));
  return (
    <>
      <HiddenMark path={path} />
      {starred && (
        <span role="img" aria-label="Favourite" className="shrink-0 text-favourite">
          <Icon name="star" className="size-3.5 fill-current" />
        </span>
      )}
    </>
  );
}

/** One diagram of the list as a card with its picture. The clicks, the keys and the menu are the list's (RowList). */
export const DiagramCard = memo(function DiagramCard({ info, project }: TileProps) {
  const [ref, near] = useNear();
  const keys = useRowList()?.keys;
  const { current } = useRowState(info.path);
  return (
    <div
      ref={ref}
      id={keys?.domId(info.path)}
      role="row"
      data-row={info.path}
      data-current={current ? "" : undefined}
      aria-rowindex={(keys?.drawn.at.get(info.path) ?? 0) + 1}
      draggable
      onDragStart={(event) => dragNotes(event, [info.path])}
      onPointerEnter={tipIfCut}
      className="ui-tile group relative rounded-xl border border-line bg-canvas shadow-card transition ease-standard hover:border-line-hover hover:shadow-hover motion-reduce:transition-none"
    >
      <div role="gridcell" className="rounded-t-xl border-b border-line bg-panel/70 p-3">
        {/* The name of the card starts with the diagram's own. */}
        <div aria-hidden="true" className="kasten-diagram-thumb border border-line">
          {near && <DiagramImage path={info.path} alt="" fallback={<Icon name="diagram" className="size-8 text-muted" />} />}
        </div>
      </div>
      <div role="gridcell" className="px-3.5 pb-3 pt-2.5">
        <div className="flex items-center gap-1.5 text-14 font-semibold">
          <span className="truncate" data-cuts="">
            {info.title}
          </span>
          <Marks path={info.path} />
          <span className="ui-card-more -my-0.5 -mr-1.5 ml-auto">
            <RowMore id={info.path} title={info.title} />
          </span>
        </div>
        <div className={`mt-0.5 truncate text-12 ${info.problem ? "text-danger" : "text-muted"}`} data-cuts="">
          {info.problem ? "Cannot be read" : [project, pages(info.pages), relativeTime(info.modified)].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
});

/** The same diagram as one line of a list. */
export const DiagramRow = memo(function DiagramRow({ info, project }: TileProps) {
  const about = info.problem ? [<span key="problem" className="text-danger">Cannot be read</span>] : [project, pages(info.pages)].filter(Boolean);
  return (
    <Row
      id={info.path}
      title={info.title}
      draggable
      onDragStart={(event) => dragNotes(event, [info.path])}
      mark={<Icon name="diagram" className="size-4 text-muted" />}
      facts={[...about, <span key="ago">{relativeTime(info.modified)}</span>]}
      actions={<RowMore id={info.path} title={info.title} />}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{info.title}</span>
        <Marks path={info.path} />
      </span>
    </Row>
  );
});
