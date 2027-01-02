// A view's pages as cards: the cover or the first lines where the view asks
// for them, the title, and the properties the view shows. The last card is
// "New". Only the lines of cards in view are drawn.

import "./list/list.css";
import "./gallery/gallery.css";

import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import { atOnce } from "../../../lib/at-once";
import { Icon } from "../../../ui/Icon";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { useHasParents } from "../sub-items";
import { CardWindow } from "./gallery/CardWindow";
import { PageCard } from "./gallery/PageCard";
import { cardShape, columnsIn } from "./gallery/sizes";
import { ALL } from "./list/groups";
import { GroupMark } from "./list/GroupMark";
import { NewField, WaitingWords } from "./list/NewLine";
import { NoPages, PageFoot } from "./list/PageFoot";
import { usePageList } from "./list/use-page-list";
import { cardPreview, cardSize, shownDefs } from "./shown";
import type { ViewProps } from "./types";

export function GalleryView(props: ViewProps) {
  // Another view is another gallery: its own current card, picks and half-typed words.
  return <Cards key={`${props.tag} ${props.view.name}`} {...props} />;
}

/** The width there is for cards, once measured. */
function useWidth(): [(el: HTMLElement | null) => void, number] {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!box) return;
    const measure = () => setWidth(box.clientWidth);
    measure();
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(box);
    return () => watch.disconnect();
  }, [box]);
  return [setBox, width];
}

function Cards(props: ViewProps) {
  const { view, schema, notes } = props;
  const preview = cardPreview(view);
  const size = cardSize(view);
  const parents = useHasParents();
  const facts = useMemo(() => shownDefs(view, schema).length, [view, schema]) + (parents ? 1 : 0);
  const pictures = useMemo(() => preview === "cover" && notes.some((n) => n.cover), [notes, preview]);
  const shape = useMemo(() => cardShape(size, preview, facts, pictures), [size, preview, facts, pictures]);
  const [box, width] = useWidth();
  const columns = columnsIn(width, shape.minWidth);
  const list = usePageList(props, "gallery", columns);
  const { keys, byPath, defs, groups, typing, api, root } = list;
  const hold = useCallback(
    (el: HTMLDivElement | null) => {
      root.current = el;
      box(el);
    },
    [root, box],
  );

  /** The cards after a group's pages: those on their way, and the one that makes a page. In a group it comes with the "+" of its header. */
  const after = (head: string, group?: string): ReactNode[] => [
    ...typing.waiting
      .filter((line) => line.head === head)
      .map((line) => (
        <div key={line.key} role="row" className="kasten-page-card is-waiting">
          <span role="gridcell" className="kasten-page-card-new">
            <WaitingWords line={line} typing={typing} />
          </span>
        </div>
      )),
    ...(group !== undefined && typing.at !== head
      ? []
      : [
          <div key="new" role="row" data-new="" data-flip={`new ${head}`} className="kasten-page-card is-new">
            <span role="gridcell" className="kasten-page-card-new">
              {typing.at === head ? (
                <NewField head={head} group={group} typing={typing} keys={keys} />
              ) : (
                <button type="button" aria-label="New page" onClick={() => list.newIn(head)}>
                  <Icon name="plus" className="size-4" />
                  New
                </button>
              )}
            </span>
          </div>,
        ]),
  ];
  const cards = (ids: readonly string[], more: ReactNode[]) => (
    <CardWindow ids={ids} keys={keys} columns={columns} height={shape.height} after={more}>
      {(path) => <PageCard note={byPath.get(path)!} defs={defs} api={api} keys={keys} preview={preview} shape={shape} />}
    </CardWindow>
  );
  return (
    <div ref={hold} className="kasten-pages is-gallery">
      {list.empty ? (
        <NoPages list={list} props={props} />
      ) : (
        <RowList label={list.label} keys={keys} still={typing.at !== null} {...list.handlers}>
          {groups?.map((group) => (
            <RowGroup key={group.head} id={group.head} name={group.label} count={group.total} mark={<GroupMark group={group} spec={list.spec!} schema={schema} />} onNew={list.canMakeIn ? list.newIn : undefined} newLabel="New page">
              {cards(group.paths, list.canMakeIn ? after(group.head, group.label) : [])}
            </RowGroup>
          ))}
          {!groups ? cards(list.paths, after(ALL)) : list.plain && cards([], after(ALL))}
        </RowList>
      )}
      <PageFoot list={list} props={props} noun="card" />
      {list.menu}
    </div>
  );
}
