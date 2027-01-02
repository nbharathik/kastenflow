import "./found.css";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { atOnce } from "../../../lib/at-once";
import type { DeckHits, SlideHas, SlideHit } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/Menu";
import { PointMenu } from "../../../shell/PointMenu";
import { selectEntry } from "../../../shell/select-entry";
import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { type ListKeys, type OpenEvent, useListKeys } from "../../../ui/useListKeys";
import { howFrom } from "../../workspace/store";
import { useDeckPreview } from "../previews";
import { newDeckFrom } from "./actions";
import { askCopyTo } from "./asks";
import { copiesLabel, FoundSlide, UNTITLED } from "./FoundSlide";
import { idOf, refOf, useFoundSlides } from "./found";
import { infoOf, LargeSlide } from "./LargeSlide";
import { openSlide } from "./open-slide";
import { SlideTray } from "./SlideTray";
import type { SlideRef } from "./slide-ref";
import { setTray, useTray } from "./tray";
import { slidesWord } from "./words";

const KINDS: { has: SlideHas; label: string }[] = [
  { has: "chart", label: "a chart" },
  { has: "picture", label: "a picture" },
  { has: "formula", label: "a formula" },
  { has: "table", label: "a table" },
  { has: "animation", label: "an animation" },
];

/** Slides shown at first, and how many more each time. */
const SHOWN = 60;

interface Props {
  query: string;
  /** Only decks of this project (its folder name). */
  project?: string | null;
  /** Not the slides of this deck: the one an editor has open. */
  except?: string;
  /** For an editor: what Enter, a click and "Insert" do with slides, in place of opening them. The finder then shows the latest slides before anything is typed. */
  onPick?(refs: SlideRef[]): void;
}

interface Hit {
  deck: DeckHits;
  hit: SlideHit;
  ref: SlideRef;
}

type OnButton = (id: string, button: HTMLElement) => void;
type Popup = { id: string; x: number; y: number; from: HTMLElement | null; copies: boolean };

/** The slides found in one deck. The deck is read once for all its pictures. */
const DeckGroup = memo(function DeckGroup({ deck, onMore, onCopies }: { deck: DeckHits; onMore: OnButton; onCopies: OnButton }) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const watcher = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "400px" });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  const preview = useDeckPreview(infoOf(deck), near);
  return (
    <RowGroup id={deck.path} name={deck.title} count={deck.slides.length}>
      <div ref={box} className="sf-grid">
        {deck.slides.map((hit) => (
          <FoundSlide key={hit.id} id={idOf({ deck: deck.path, slide: hit.id })} deck={deck} hit={hit} preview={preview} onMore={onMore} onCopies={onCopies} />
        ))}
      </div>
    </RowGroup>
  );
});

/** How many cards stand side by side, for the arrow keys. */
export function useColumns(keys: ListKeys, shown: unknown): number {
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const grid = keys.el?.querySelector<HTMLElement>(".sf-grid");
    if (!grid) return;
    const read = () => setColumns(Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").filter((size) => size.endsWith("px")).length));
    read();
    const watcher = new ResizeObserver(atOnce(read));
    watcher.observe(grid);
    return () => watcher.disconnect();
  }, [keys, shown]);
  return columns;
}

/**
 * The slides of every deck that hold the words of `query`, as pictures in groups by deck. Enter opens the deck at the slide, Space shows it
 * large, X picks; what is picked stays picked through other searches, for a new deck or to add to one. Shows nothing while nothing is asked.
 */
export function FoundSlides({ query, project = null, except, onPick }: Props) {
  const inserting = onPick !== undefined;
  const of = inserting ? "insert" : "page";
  const tray = useTray((s) => s[of]);
  const [has, setHas] = useState<readonly SlideHas[]>([]);
  const [limit, setLimit] = useState(SHOWN);
  const asked = inserting || query.trim() !== "" || has.length > 0;
  const { found, old, error, again } = useFoundSlides(asked ? { query, project, has, limit, except } : null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [large, setLarge] = useState<string | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  useEffect(() => {
    setLimit(SHOWN);
  }, [query, project, has]);

  const hits = useMemo(() => {
    const all = new Map<string, Hit>();
    for (const deck of found?.decks ?? []) for (const hit of deck.slides) all.set(idOf({ deck: deck.path, slide: hit.id }), { deck, hit, ref: refOf(deck, hit) });
    return all;
  }, [found]);
  const rows = useMemo(() => (found?.decks ?? []).map((deck) => ({ id: deck.path, items: deck.slides.map((hit) => idOf({ deck: deck.path, slide: hit.id })) })), [found]);
  const picked = useMemo(() => tray.map(idOf), [tray]);
  const refsOf = (ids: readonly string[]): SlideRef[] => {
    const had = new Map(tray.map((ref) => [idOf(ref), ref]));
    return ids.flatMap((id) => had.get(id) ?? hits.get(id)?.ref ?? []);
  };
  /** What an act is for: everything picked, or else the slide in front. */
  const subjects = (id: string | null | undefined): SlideRef[] => (tray.length > 0 ? tray : id ? refsOf([id]) : []);

  const makeDeck = async (refs: SlideRef[]) => {
    if (refs.length > 0 && (await newDeckFrom(refs, project))) setTray(of, []);
  };
  const copyTo = (refs: SlideRef[]) => askCopyTo(refs, () => setTray(of, []));
  const open = (id: string, event: OpenEvent) => {
    const hit = hits.get(id);
    if (!hit) return;
    if (!onPick) return openSlide(hit.deck.path, hit.hit.id, howFrom(event));
    // Once some are picked a click picks more, and Enter inserts them all.
    if (tray.length > 0 && event.button !== undefined) return keys.pick(id);
    onPick(subjects(id));
  };

  const [columns, setColumns] = useState(1);
  const keys = useListKeys({
    rows,
    layout: "gallery",
    columns,
    pickable: true,
    picked,
    onPicked: (ids) => setTray(of, refsOf(ids)),
    // Picked for another search: out of sight, not gone.
    staysPicked: () => true,
    peek: large,
    onPeek: setLarge,
    onOpen: open,
    onMenu: (id, { x, y }) => setPopup({ id, x, y, from: null, copies: false }),
    textOf: (id) => hits.get(id)?.hit.title ?? "",
    ...(inserting ? {} : { onNew: (near: string | null) => void makeDeck(subjects(near)) }),
    actions: {
      ...(inserting ? {} : { move: () => copyTo(subjects(keys.state.current)) }),
      all: () => {
        const id = keys.state.current;
        const at = id && document.getElementById(keys.domId(id))?.getBoundingClientRect();
        if (at) setPopup({ id, x: at.left + 24, y: at.top + 24, from: null, copies: false });
      },
    },
  });
  const across = useColumns(keys, found);
  if (across !== columns) setColumns(across);

  const popupBy = useCallback((copies: boolean) => (id: string, button: HTMLElement) => {
    const at = button.getBoundingClientRect();
    anchor.current = button;
    setPopup((now) => (now?.id === id && now.from === button ? null : { id, x: at.left, y: at.bottom + 4, from: button, copies }));
  }, []);
  const onMore = useMemo(() => popupBy(false), [popupBy]);
  const onCopies = useMemo(() => popupBy(true), [popupBy]);

  const menuItems = ({ id, copies }: Popup): MenuEntry[] => {
    const at = hits.get(id);
    if (!at) return [];
    const { deck, hit, ref } = at;
    const others: MenuEntry[] = hit.copies.map((copy) => ({
      id: `${copy.path}#${copy.id}`,
      label: `${copy.deckTitle}, slide ${copy.number}`,
      onSelect: () => (onPick ? onPick([{ deck: copy.path, slide: copy.id, title: hit.title, deckTitle: copy.deckTitle, number: copy.number, of: copy.of }]) : openSlide(copy.path, copy.id)),
    }));
    if (copies) return [{ heading: "The same slide is in" }, { label: `${deck.title}, slide ${hit.number}`, onSelect: () => open(id, {} as OpenEvent) }, ...others];
    const refs = subjects(id);
    const these = refs.length === 1 && refs[0] === ref ? "this slide" : slidesWord(refs.length);
    return [
      onPick ? { label: `Insert ${these}`, hint: "Enter", onSelect: () => onPick(refs) } : { label: "Open", hint: "Enter", onSelect: () => openSlide(deck.path, hit.id) },
      ...(onPick ? [] : [{ label: "Open in new tab", hint: "Ctrl+Enter", onSelect: () => openSlide(deck.path, hit.id, "tab") }]),
      { label: "Show large", hint: "Space", onSelect: () => setLarge(id) },
      selectEntry(keys, id),
      ...(onPick
        ? []
        : (["divider", { label: `New deck from ${these}`, hint: "C", onSelect: () => void makeDeck(refs) }, { label: `Copy ${these} to…`, hint: "M", onSelect: () => copyTo(refs) }] satisfies MenuEntry[])),
      ...(others.length > 0 ? [{ label: copiesLabel(deck.path, hit.copies).replace(/^in/, "In"), submenu: others }] : []),
    ];
  };

  const front = large ? hits.get(large) : undefined;
  const nothing = found !== null && !old && found.total === 0 && found.waiting === 0;
  // Nothing to say: no section. A finder of its own says that nothing was found.
  const hidden = !asked || (!inserting && !error && has.length === 0 && (found === null || (found.total === 0 && (nothing || old || found.waiting > 0))));
  const shownCount = found ? found.decks.reduce((sum, deck) => sum + deck.slides.length, 0) : 0;

  return (
    <>
      {!hidden && (
        <section aria-label="Slides found" className="sf">
          <div className="sf-head">
            <h2 className="mr-2 text-13 font-semibold">
              Slides {found && !nothing && <span className="font-normal text-muted">{shownCount < found.total ? `${shownCount.toLocaleString()} of ${found.total.toLocaleString()}` : found.total.toLocaleString()}</span>}
            </h2>
            <span role="group" aria-label="Only slides with" className="flex flex-wrap items-center gap-1 text-12 text-muted">
              with
              {KINDS.map((kind) => (
                <Chip key={kind.has} selected={has.includes(kind.has)} onClick={() => setHas(has.includes(kind.has) ? has.filter((one) => one !== kind.has) : [...has, kind.has])}>
                  {kind.label}
                </Chip>
              ))}
            </span>
            {found !== null && found.waiting > 0 && !old && <span className="text-12 text-muted">Reading {found.waiting.toLocaleString()} more {found.waiting === 1 ? "deck" : "decks"}…</span>}
          </div>
          {error && (
            <p role="alert" className="flex items-center gap-2 py-2 text-13">
              Slides could not be searched: {error}
              <Button size="sm" onClick={again}>
                Try again
              </Button>
            </p>
          )}
          {nothing && !error && <p className="py-2 text-13 text-muted">{query.trim() ? `No slide${has.length > 0 ? " with that" : ""} says “${query.trim()}”.` : "No slide has that."}</p>}
          {rows.length > 0 && (
            <div className="sf-results" data-old={old ? "" : undefined}>
              <RowList label="Slides found" keys={keys} still>
                {found!.decks.map((deck) => (
                  <DeckGroup key={deck.path} deck={deck} onMore={onMore} onCopies={onCopies} />
                ))}
              </RowList>
              {shownCount < found!.total && (
                <Button tone="quiet" onClick={() => setLimit((n) => n + SHOWN)}>
                  Show more
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      <SlideTray of={of} slides={tray} {...(onPick ? { onInsert: () => onPick(tray) } : {})} onNewDeck={() => void makeDeck(tray)} onCopy={() => copyTo(tray)} />
      {popup && hits.has(popup.id) && (
        <PointMenu x={popup.x} y={popup.y} label={hits.get(popup.id)!.hit.title || UNTITLED} items={menuItems(popup)} anchor={popup.from ? anchor : undefined} onClose={() => setPopup(null)} />
      )}
      {front && large && (
        <LargeSlide
          slide={front.ref}
          modified={front.deck.modified}
          picked={picked.includes(large)}
          open={onPick ? "Insert" : "Open"}
          onStep={(to) => keys.press({ type: "go", to })}
          onPick={() => keys.pick(large)}
          onOpen={(event, slide, number) => {
            setLarge(null);
            const { deck } = front;
            if (!onPick) return openSlide(deck.path, slide, event ? howFrom(event) : "here");
            onPick(slide === front.hit.id ? subjects(large) : [{ ...front.ref, slide, title: "", number }]);
          }}
          onClose={() => setLarge(null)}
        />
      )}
    </>
  );
}
