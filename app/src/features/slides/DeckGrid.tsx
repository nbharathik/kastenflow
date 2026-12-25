import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

import type { DeckInfo } from "../../lib/vault/types";
import { useWindow } from "../../lib/use-window";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import type { ListKeys } from "../../ui/useListKeys";
import { LeafPlace } from "./cards/LeafPanel";
import { useAgentsAsked } from "./cards/marks";
import { openFaces, sweepFaces } from "./cards/pictures";
import { openPutAway } from "./cards/put-away";
import { useShowKeys } from "./cards/show-keys";
import { DeckCard, type DeckItemProps, DeckRow } from "./DeckCard";
import type { DeckView } from "./home-prefs";
import { CARD_GAP, type Shelf } from "./shelf";
import { useDecks } from "./store";

/** A row's height in the list view (home.css). */
const ROW = 40;
/** Cards a first screen may hold: their pictures of last time are brought back before the others. */
const FIRST = 40;

type Shared = Pick<DeckItemProps, "onNamed" | "onMenu" | "onDrag">;

interface Props extends Shared {
  decks: readonly DeckInfo[];
  keys: ListKeys;
  view: DeckView;
  shelf: Shelf;
  /** The projects' names, by folder. */
  projects: ReadonlyMap<string, string>;
  /** The decks open in a tab. */
  open: ReadonlySet<string>;
  /** The deck whose name is being typed. */
  naming: string | null;
  /** The day each talk is given, in words, by deck. */
  given?: ReadonlyMap<string, string>;
}

/** Every deck once, as cards or as rows, with the app's list keys. Only the lines in view are drawn. */
export function DeckGrid({ decks, keys, view, shelf, projects, open, naming, given, ...shared }: Props) {
  const byPath = useMemo(() => new Map(decks.map((deck) => [deck.path, deck])), [decks]);
  const ids = useMemo(() => decks.map((deck) => deck.path), [decks]);
  useShowKeys(keys);
  useAgentsAsked();
  usePicturesOf(ids);
  const item = (id: string): ReactNode => {
    const info = byPath.get(id);
    if (!info) return null;
    const Item = view === "list" ? DeckRow : DeckCard;
    return <Item key={id} info={info} project={info.project ? (projects.get(info.project) ?? info.project) : null} open={open.has(id)} naming={naming === id} given={given?.get(id)} {...shared} />;
  };
  return (
    <>
      <RowList label="Decks" keys={keys} data-view={view} className="sh-decks">
        {view === "list" ? (
          <RowWindow ids={ids} height={ROW}>
            {item}
          </RowWindow>
        ) : (
          <CardLines ids={ids} keys={keys} shelf={shelf} item={item} />
        )}
      </RowList>
      <LeafPlace keys={keys} byPath={byPath} />
    </>
  );
}

/** Brings back the pictures the cards showed last, and forgets those of decks that are gone. */
function usePicturesOf(ids: readonly string[]): void {
  const first = useRef(ids);
  // Before the cards are painted: what was put away belongs to the vault that is open now.
  useLayoutEffect(openPutAway, []);
  useEffect(() => void openFaces(first.current.slice(0, FIRST)), []);
  const all = useDecks((s) => (s.loaded ? s.list : null));
  useEffect(() => {
    if (all && all.length > 0) sweepFaces(new Set(all.map((deck) => deck.path)));
  }, [all]);
}

/** The cards in lines of one height, of which those in view are drawn. */
function CardLines({ ids, keys, shelf, item }: { ids: readonly string[]; keys: ListKeys; shelf: Shelf; item(id: string): ReactNode }) {
  const { columns, line, picture } = shelf;
  const { list, range, before, after, reveal } = useWindow<HTMLDivElement>(Math.ceil(ids.length / columns), line, true, { top: CARD_GAP, bottom: CARD_GAP });
  const latest = useRef({ ids, columns, reveal });
  useLayoutEffect(() => {
    latest.current = { ids, columns, reveal };
  });
  // The keys find a card that is not drawn through this.
  useLayoutEffect(() => {
    const find = (id: string) => {
      const at = latest.current.ids.indexOf(id);
      if (at >= 0) latest.current.reveal(Math.floor(at / latest.current.columns));
      return at >= 0;
    };
    keys.windows.add(find);
    return () => void keys.windows.delete(find);
  }, [keys]);
  // The card with the focus may just have been scrolled out of what is drawn.
  useLayoutEffect(() => {
    keys.keepFocus();
  }, [keys, range.start, range.end]);
  return (
    <div ref={list} role="presentation" style={{ paddingTop: before, paddingBottom: after, "--sh-picture": `${picture}px` } as React.CSSProperties}>
      {/* One grid for all of them: a card that moves to another line stays the same card, and keeps its picture. */}
      <div role="presentation" className="sh-cards" style={{ gridAutoRows: line, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {ids.slice(range.start * columns, range.end * columns).map(item)}
      </div>
    </div>
  );
}
