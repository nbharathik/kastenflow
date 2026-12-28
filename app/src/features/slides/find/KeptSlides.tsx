import "./found.css";

import type { Deck } from "@kasten-slides/wasm";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { DeckInfo } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/Menu";
import { PointMenu } from "../../../shell/PointMenu";
import { selectEntry } from "../../../shell/select-entry";
import { Button, IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { useRowState } from "../../../ui/Row";
import { RowList, useRowList } from "../../../ui/RowList";
import { type OpenEvent, useListKeys } from "../../../ui/useListKeys";
import { howFrom } from "../../workspace/store";
import { useDeckPreview } from "../previews";
import { useDecks } from "../store";
import { askCopyTo } from "./asks";
import { useDrawTurn } from "./draw-turns";
import { SlidePicture } from "./FoundSlide";
import { useColumns } from "./FoundSlides";
import { rename, takeOut } from "./keep-acts";
import { type KeptSlide, keptDeckOf, keptIn } from "./kept";
import { NameDialog } from "./NameDialog";
import { openSlide } from "./open-slide";
import type { SlideRef } from "./slide-ref";
import { slidesWord } from "./words";

type Popup = { id: string; x: number; y: number; from: HTMLElement | null };

const Card = memo(function Card({ kept, deck, onMore }: { kept: KeptSlide; deck: Deck; onMore(id: string, button: HTMLElement): void }) {
  const id = kept.ref.slide;
  const keys = useRowList()!.keys;
  const { current, picked } = useRowState(id);
  const drawn = useDrawTurn(true);
  return (
    <div id={keys.domId(id)} data-row={id} data-current={current ? "" : undefined} data-picked={picked ? "" : undefined} role="row" aria-selected={picked} className="sf-card ui-row">
      <span role="gridcell" className="sf-pick ui-row-pick" data-pick="">
        <span role="checkbox" aria-checked={picked} aria-label={`Pick ${kept.name}`} className="ui-row-check">
          <Icon name="check" className="size-3" />
        </span>
      </span>
      <span role="gridcell" className="sf-main">
        <span className="sf-picture">{drawn && <SlidePicture deck={deck} slide={id} />}</span>
        <span className="sf-title" title={kept.name}>
          {kept.name}
        </span>
        <span className="sf-snippet">{kept.from ? `from ${kept.from.deckTitle}` : ""}</span>
      </span>
      <span role="gridcell" className="sf-more ui-row-actions">
        <IconButton icon="more" size="sm" label={`More for ${kept.name}`} title="More" aria-haspopup="menu" tabIndex={current ? 0 : -1} onClick={(event) => onMore(id, event.currentTarget)} />
      </span>
    </div>
  );
});

interface Props {
  /** For an editor: what Enter and a click do with slides, in place of opening the deck they are kept in. It then also says when nothing is kept. */
  onPick?(refs: SlideRef[]): void;
}

/** The slides kept for use again. Nothing at all while there are none, unless an editor asks for them. */
export function KeptSlides({ onPick }: Props) {
  const deck = useDecks((s) => keptDeckOf(s.list));
  const loaded = useDecks((s) => s.loaded);
  useEffect(() => void (loaded || useDecks.getState().load()), [loaded]);
  if (deck) return <Kept key={deck.path} info={deck} {...(onPick ? { onPick } : {})} />;
  if (!onPick || !loaded) return null;
  return <p className="py-2 text-13 text-muted">No slide is kept yet. Choose “Keep for use again” in the menu of a slide, and it is here for every deck.</p>;
}

function Kept({ info, onPick }: { info: DeckInfo } & Props) {
  const deck = useDeckPreview(info);
  const all = useMemo(() => (deck ? keptIn(info.path, deck) : []), [deck, info.path]);
  const byId = useMemo(() => new Map(all.map((one) => [one.ref.slide, one])), [all]);
  const rows = useMemo(() => all.map((one) => one.ref.slide), [all]);
  const [picked, setPicked] = useState<string[]>([]);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [renaming, setRenaming] = useState<KeptSlide | null>(null);
  const [columns, setColumns] = useState(1);
  const anchor = useRef<HTMLElement | null>(null);

  const keptOf = (ids: readonly string[]): KeptSlide[] => ids.flatMap((id) => byId.get(id) ?? []);
  /** What an act is for: everything picked when the slide is among it or none is meant, or else the slide. */
  const subjects = (id: string): KeptSlide[] => keptOf(picked.includes(id) ? rows.filter((row) => picked.includes(row)) : [id]);
  const refs = (kept: readonly KeptSlide[]): SlideRef[] => kept.map((one) => one.ref);
  const copy = (kept: readonly KeptSlide[]) => askCopyTo(refs(kept), () => setPicked([]));
  const open = (id: string, event?: OpenEvent) => {
    if (!onPick) return openSlide(info.path, id, event ? howFrom(event) : "here");
    if (picked.length > 0 && event?.button !== undefined) return keys.pick(id);
    onPick(refs(picked.length > 0 ? keptOf(rows.filter((row) => picked.includes(row))) : keptOf([id])));
  };
  const keys = useListKeys({
    rows,
    layout: "gallery",
    columns,
    pickable: true,
    picked,
    onPicked: setPicked,
    onOpen: open,
    onMenu: (id, { x, y }) => setPopup({ id, x, y, from: null }),
    textOf: (id) => byId.get(id)?.name ?? "",
    actions: {
      ...(onPick ? {} : { move: (ids: string[]) => copy(keptOf(ids)) }),
      trash: (ids) => void takeOut(keptOf(ids)),
      all: () => {
        const id = keys.state.current;
        const at = id && document.getElementById(keys.domId(id))?.getBoundingClientRect();
        if (at) setPopup({ id, x: at.left + 24, y: at.top + 24, from: null });
      },
    },
  });
  const across = useColumns(keys, deck);
  if (across !== columns) setColumns(across);
  const onMore = useCallback((id: string, button: HTMLElement) => {
    const at = button.getBoundingClientRect();
    anchor.current = button;
    setPopup((now) => (now?.id === id && now.from === button ? null : { id, x: at.left, y: at.bottom + 4, from: button }));
  }, []);

  const menu = (id: string): MenuEntry[] => {
    const kept = subjects(id);
    const one = byId.get(id);
    if (!one) return [];
    const these = kept.length === 1 ? "this slide" : slidesWord(kept.length);
    const { from } = one;
    return [
      onPick ? { label: `Insert ${these}`, hint: "Enter", onSelect: () => onPick(refs(kept)) } : { label: "Open", hint: "Enter", onSelect: () => open(id) },
      // The dialog of an editor is about its one deck.
      ...(onPick ? [] : [{ label: `Copy ${these} to…`, hint: "M", onSelect: () => copy(kept) }]),
      selectEntry(keys, id),
      { label: "Rename…", onSelect: () => setRenaming(one) },
      ...(from && !onPick && useDecks.getState().list.some((known) => known.path === from.deck) ? [{ label: `Open “${from.deckTitle}”`, onSelect: () => openSlide(from.deck, from.slide) }] : []),
      "divider",
      { label: `Take ${these} out`, hint: "Del", onSelect: () => void takeOut(kept) },
    ];
  };

  return (
    <section aria-label="Kept slides" className="sf">
      <div className="sf-head">
        <h2 className="mr-2 text-13 font-semibold">
          Kept slides <span className="font-normal text-muted">{info.slides.toLocaleString()}</span>
        </h2>
        {onPick && picked.length > 0 && (
          <Button size="sm" tone="primary" onClick={() => onPick(refs(keptOf(rows.filter((row) => picked.includes(row)))))}>
            Insert {slidesWord(picked.length)}
          </Button>
        )}
      </div>
      {deck && (
        <RowList label="Kept slides" keys={keys}>
          <div className="sf-grid">
            {all.map((kept) => (
              <Card key={kept.ref.slide} kept={kept} deck={deck} onMore={onMore} />
            ))}
          </div>
        </RowList>
      )}
      {popup && byId.has(popup.id) && <PointMenu x={popup.x} y={popup.y} label={byId.get(popup.id)!.name} items={menu(popup.id)} anchor={popup.from ? anchor : undefined} onClose={() => setPopup(null)} />}
      {renaming && <NameDialog title="Rename the kept slide" name={renaming.name} act="Rename" onName={(name) => rename(renaming, name)} onClose={() => setRenaming(null)} />}
    </section>
  );
}
