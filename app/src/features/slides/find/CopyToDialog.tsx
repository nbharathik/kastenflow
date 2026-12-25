import "./keep.css";

import { type KeyboardEvent, memo, useMemo, useRef, useState } from "react";

import type { DeckInfo } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Modal } from "../../../ui/Modal";
import { Segmented } from "../../../ui/Segmented";
import { projectTitle } from "../../boards/store";
import { useWorkspace } from "../../workspace/store";
import { DeckThumb } from "../DeckThumb";
import { useDeckPreview } from "../previews";
import { useDecks } from "../store";
import { useInView } from "../use-in-view";
import { newDeckName } from "./actions";
import { lastLook, rememberLook } from "./copy-look";
import type { CopyLook, CopyTarget } from "./copy-slides";
import { useDrawTurn } from "./draw-turns";
import { copyTo } from "./keep-acts";
import type { SlideRef } from "./slide-ref";
import { slidesWord } from "./words";

const MOST = 60;

const LOOKS = [
  { value: "deck", label: "This deck's look" },
  { value: "own", label: "Keep its own" },
] as const satisfies readonly { value: CopyLook; label: string }[];

/** The first slide of a deck, small. */
const Picture = memo(function Picture({ deck }: { deck: DeckInfo }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInView(box);
  const preview = useDeckPreview(deck, near);
  const drawn = useDrawTurn(near && preview !== null);
  return (
    <span ref={box} className="sk-picture">
      {drawn && <DeckThumb deck={preview} />}
    </span>
  );
});

/** Whether every slide is of this deck already. */
const allFrom = (slides: readonly SlideRef[], path: string): boolean => slides.every((slide) => slide.deck === path);

interface Props {
  slides: readonly SlideRef[];
  onDone?: (() => void) | undefined;
  onClose(): void;
}

/** "Copy to…": the deck that slides are copied to, the one changed last first, or a new one, and the look they have there. */
export function CopyToDialog({ slides, onDone, onClose }: Props) {
  const list = useDecks((s) => s.list);
  const notes = useWorkspace((s) => s.notes);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [look, setLook] = useState<CopyLook>(lastLook);
  const [busy, setBusy] = useState(false);
  const { decks, more } = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const fit = list.filter((deck) => !deck.problem && !deck.kept && !allFrom(slides, deck.path) && terms.every((term) => deck.title.toLowerCase().includes(term))).sort((a, b) => b.modified - a.modified);
    return { decks: fit.slice(0, MOST), more: Math.max(0, fit.length - MOST) };
  }, [list, query, slides]);
  const newTitle = query.trim() || newDeckName(slides);
  // Enter takes the deck that was typed for; the new one when none is called that.
  const current = Math.min(at ?? (decks.length > 0 ? 1 : 0), decks.length);

  const choose = async (index: number) => {
    const deck = decks[index - 1];
    if (busy || (index > 0 && !deck)) return;
    const target: CopyTarget = deck ? { deck: deck.path } : { newDeck: newTitle, project: list.find((one) => one.path === slides[0]?.deck)?.project ?? null };
    setBusy(true);
    if (await copyTo(slides, target, deck?.title ?? newTitle, look)) {
      onDone?.();
      onClose();
    } else setBusy(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") void choose(current);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") setAt((current + (event.key === "ArrowDown" ? 1 : decks.length)) % (decks.length + 1));
    else return;
    event.preventDefault();
  };
  const option = (index: number) => ({
    id: `sk-copy-${index}`,
    type: "button" as const,
    role: "option",
    tabIndex: -1,
    "aria-selected": index === current,
    ref: (row: HTMLButtonElement | null) => void (at !== null && index === current && row?.scrollIntoView?.({ block: "nearest" })),
    onClick: () => void choose(index),
    className: "sk-option",
  });
  return (
    <Modal label={`Copy ${slidesWord(slides.length)} to a deck`} onClose={onClose} className="w-[min(480px,94vw)] p-5">
      <h2 className="text-16 font-semibold">Copy {slidesWord(slides.length)} to…</h2>
      <input
        autoFocus
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="sk-copy"
        aria-activedescendant={`sk-copy-${current}`}
        aria-label="Find a deck"
        placeholder="Find a deck"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setAt(null);
        }}
        onKeyDown={onKeyDown}
        className="ui-field mt-3 w-full"
      />
      <div id="sk-copy" role="listbox" aria-label="Decks" aria-busy={busy} className="mt-2 h-[min(360px,46vh)] overflow-auto">
        <button {...option(0)}>
          <span className="sk-picture is-new">
            <Icon name="plus" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-14">New deck</span>
            <span className="block truncate text-12 text-muted">{newTitle}</span>
          </span>
        </button>
        {decks.map((deck, index) => (
          <button key={deck.path} {...option(index + 1)}>
            <Picture deck={deck} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-14">{deck.title}</span>
              <span className="block truncate text-12 text-muted">{[deck.project && projectTitle(notes, deck.project), slidesWord(deck.slides)].filter(Boolean).join(" · ")}</span>
            </span>
          </button>
        ))}
        {more > 0 && <p className="px-2 py-1.5 text-12 text-muted">{more.toLocaleString()} more. Type to find one.</p>}
        {decks.length === 0 && query.trim() !== "" && <p className="px-2 py-1.5 text-13 text-muted">No deck is called that.</p>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Segmented
          radio
          label="Look"
          value={look}
          choices={LOOKS}
          onChange={(next) => {
            setLook(next);
            rememberLook(next);
          }}
        />
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}
