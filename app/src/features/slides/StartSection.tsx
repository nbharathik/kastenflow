import { type KeyboardEvent, memo, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import { useCalmOrder } from "../../lib/calm-order";
import { whenIdle } from "../../lib/idle";
import type { DeckInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { tipIfCut, useRowState } from "../../ui/Row";
import { RowList, useRowList } from "../../ui/RowList";
import { useListKeys } from "../../ui/useListKeys";
import { type OpenHow, howFrom } from "../workspace/store";
import { openRecord } from "../workspace/vault-window";
import { DeckThumb } from "./DeckThumb";
import { type Design, useBlankDeck, useDesignDeck, useDesigns } from "./designs";
import { MINE, startDeck } from "./make-deck";
import { useDeckPreview } from "./previews";
import { PLAIN, type StartItem, foldStart, keepRow, useStartKept } from "./start-kept";
import { askForDeck, useAssistantThere, useStartWays } from "./start-ways";
import { useDecks } from "./store";
import { useInView } from "./use-in-view";
import { useWidth } from "../../lib/use-width";
import "./start.css";

const SIZE = { w: 960, h: 540 };
/** No picture is narrower, unless the pane is; start.css has the same gap, and the width of "All designs". */
const TILE_MIN = 150;
const GAP = 16;
const ALL_WIDTH = 88;

const BLANK = "start:blank";
const ALL = "start:all";

/** How many pictures stand in one line beside "All designs". */
export const tilesIn = (width: number): number => Math.max(2, Math.floor((width - ALL_WIDTH) / (TILE_MIN + GAP)));

/** The designs in the order of the row: those used last, then the person's own, then the others. The plain one is the blank deck. */
export function rowOf(used: readonly string[], templates: readonly DeckInfo[], designs: readonly Design[]): StartItem[] {
  const mine = templates.filter((info) => !info.problem).map((info) => ({ id: `${MINE}${info.path}`, title: info.title }));
  const all = designs.map(({ name }) => ({ id: name, title: name }));
  const there = new Map([...mine, ...all].map((item) => [item.id, item]));
  const now = all.filter((_, i) => !designs[i]!.card?.earlier);
  const ids = [...used, ...[...mine, ...now].map((item) => item.id)].filter((id) => id !== PLAIN);
  return [...new Set(ids)].flatMap((id) => there.get(id) ?? []);
}

const same = (a: readonly StartItem[], b: readonly StartItem[]) => a.length === b.length && a.every((item, i) => item.id === b[i]!.id && item.title === b[i]!.title);
const idOf = ({ id }: StartItem) => id;

/** The row to show: what was shown last at once, then what there is now. */
function useRow(): readonly StartItem[] {
  const { used, row } = useStartKept();
  const templates = useDecks((s) => s.templates);
  const read = useDecks((s) => s.loaded || s.failed !== null);
  const designs = useDesigns();
  const known = read && designs.some(({ card }) => card);
  const now = useMemo(() => (known ? rowOf(used, templates, designs).slice(0, 12) : null), [known, used, templates, designs]);
  useEffect(() => {
    if (now && !same(row, now)) keepRow(now);
  }, [now, row]);
  return now ?? row;
}

/** One place of the section, as the list's keys and pointer know it. */
function Place({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const keys = useRowList()?.keys;
  const { current } = useRowState(id);
  return (
    <div id={keys?.domId(id)} role="row" data-row={id} data-current={current ? "" : undefined} aria-rowindex={(keys?.drawn.at.get(id) ?? 0) + 1} onPointerEnter={tipIfCut} className={className}>
      {children}
    </div>
  );
}

function Tile({ id, title, children }: { id: string; title: string; children(near: boolean): ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  // The page itself is drawn first; making a design is work that can wait for a quiet moment.
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const stop = whenIdle(() => setRested(true), 500);
    return stop;
  }, []);
  const near = useInView(box) && rested;
  return (
    <Place id={id} className="st-tile">
      <span ref={box} role="presentation" className="st-picture">
        {children(near)}
      </span>
      <span role="gridcell" className="st-name" data-cuts="">
        {title}
      </span>
    </Place>
  );
}

function BlankPicture({ near }: { near: boolean }) {
  return <DeckThumb deck={useBlankDeck(PLAIN, near)} hints />;
}
function DesignPicture({ name, near }: { name: string; near: boolean }) {
  return <DeckThumb deck={useDesignDeck(name, SIZE, near)} />;
}
function OwnPicture({ info, near }: { info: DeckInfo; near: boolean }) {
  return <DeckThumb deck={useDeckPreview(info, near)} />;
}

const DesignTile = memo(function DesignTile({ id, title }: StartItem) {
  const info = useDecks((s) => (id.startsWith(MINE) ? s.templates.find(({ path }) => path === id.slice(MINE.length)) : undefined));
  return (
    <Tile id={id} title={title}>
      {(near) => (info ? <OwnPicture info={info} near={near} /> : id.startsWith(MINE) ? <DeckThumb deck={null} /> : <DesignPicture name={id} near={near} />)}
    </Tile>
  );
});

interface Props {
  /** Opens the New deck window on its designs. */
  onDesigns(): void;
  /** Opens it on the pages. */
  onPages(): void;
  /** Where a deck made here goes; the library when left out. */
  project?: string | null;
  /** `/` pressed in the section. */
  onFilter?(): void;
  /** The arrows went past the section's first or last line, for the page to go on in the section before or after it. */
  onLeave?(to: "up" | "down"): void;
}

/** "Start a deck": one row of the designs as real slides, where a press makes the deck and opens it, and the other ways in words under it. */
export function StartSection(props: Props) {
  const { folded } = useStartKept();
  const body = useId();
  return (
    <section aria-label="Start a deck" className="st-section">
      <h2 className="st-head">
        <button type="button" aria-expanded={!folded} aria-controls={folded ? undefined : body} onClick={() => foldStart(!folded)}>
          Start a deck
          <Icon name="chevron" className="st-chevron size-3.5" />
        </button>
      </h2>
      {/* Folded, it neither loads the slide engine nor looks for an assistant. */}
      {!folded && (
        <div id={body}>
          <StartRow key={openRecord() ?? ""} {...props} />
        </div>
      )}
    </section>
  );
}

function StartRow({ onDesigns, onPages, project = null, onFilter, onLeave }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const count = tilesIn(useWidth(box));
  // A deck made elsewhere puts its design first only when the pointer and the keyboard have left.
  const { rows: row, section } = useCalmOrder(useRow(), idOf);
  const tiles = useMemo(() => row.slice(0, count - 1), [row, count]);
  const start = useStartWays(project);
  const canAsk = useAssistantThere();

  const words = useMemo(
    () => [
      { id: "start:talk", label: "Write a talk" },
      { id: "start:page", label: "From a page" },
      { id: "start:outline", label: "From an outline" },
      { id: "start:powerpoint", label: "From PowerPoint" },
      ...(canAsk ? [{ id: "start:ask", label: "Ask the assistant" }] : []),
    ],
    [canAsk],
  );
  const ids = useMemo(() => [BLANK, ...tiles.map(({ id }) => id), ALL, ...words.map(({ id }) => id)], [tiles, words]);

  const run = (id: string, how: OpenHow) => {
    const ways: Record<string, () => void> = {
      [ALL]: onDesigns,
      "start:talk": start.talk,
      "start:page": onPages,
      "start:outline": start.outline,
      "start:powerpoint": start.powerpoint,
      "start:ask": () => void askForDeck(),
    };
    const way = ways[id];
    if (way) return way();
    start.make(() => startDeck({ template: id === BLANK ? PLAIN : id, examples: false, size: SIZE, project }, how));
  };
  // A line of the keys is the row of pictures; the words are the line under it.
  const columns = tiles.length + 2;
  const keys = useListKeys({
    rows: ids,
    layout: "gallery",
    columns,
    onOpen: (id, event) => run(id, howFrom(event)),
    onTick: ([id]) => id && run(id, "right"),
    onNew: onDesigns,
    ...(onFilter ? { onFilter } : {}),
    textOf: (id) => words.find((word) => word.id === id)?.label ?? tiles.find((tile) => tile.id === id)?.title ?? (id === BLANK ? "Blank" : "All designs"),
  });
  const onKeyDown = (event: KeyboardEvent) => {
    if (!onLeave || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target as HTMLElement).hasAttribute("data-list-keys")) return;
    const at = ids.indexOf(keys.state.current ?? "");
    const to = event.key === "ArrowUp" && at < columns ? "up" : event.key === "ArrowDown" && at >= columns ? "down" : null;
    if (!to) return;
    // Before the list's own keys, which would stay here.
    event.preventDefault();
    onLeave(to);
  };

  return (
    <div ref={section} onKeyDown={onKeyDown}>
      <RowList label="Ways to start a deck" keys={keys} aria-busy={start.making || undefined} className="st-list">
        <div ref={box} role="presentation" className="st-row" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr)) ${ALL_WIDTH}px` }}>
          <Tile id={BLANK} title="Blank">
            {(near) => <BlankPicture near={near} />}
          </Tile>
          {tiles.map((item) => (
            <DesignTile key={item.id} {...item} />
          ))}
          {/* Nothing is known yet: the places are kept, so that nothing moves when the designs come. */}
          {row.length === 0 && Array.from({ length: count - 1 }, (_, i) => <span key={i} aria-hidden="true" className="st-picture" />)}
          <Place id={ALL} className="st-all">
            <span role="gridcell">All designs</span>
          </Place>
        </div>
        <div role="presentation" className="st-words">
          {words.map(({ id, label }) => (
            <Place key={id} id={id} className="st-word">
              <span role="gridcell">{id === "start:powerpoint" && start.importing ? "Importing…" : label}</span>
            </Place>
          ))}
        </div>
      </RowList>
      {start.field}
    </div>
  );
}
