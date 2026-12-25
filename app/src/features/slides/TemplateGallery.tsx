import { pageSizes } from "@kasten-slides/wasm";
import type { Deck } from "@kasten-slides/wasm";
import { memo, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "../../ui/Button";
import { DeckThumb } from "./DeckThumb";
import { type Design, useDesignDeck, useDesigns } from "./designs";
import { OwnTemplate } from "./OwnTemplate";
import { useDecks } from "./store";
import { useInView } from "./use-in-view";

/** The `value` of a template of the person's own is this and its path. */
export const MINE = "mine:";

/** The shapes of slide the New deck form offers, as the engine names them, with how each is said to a person. */
export interface Shape {
  name: string;
  w: number;
  h: number;
}

/** The page sizes by name: 16:9, 16:10, 4:3 and 1:1. */
export function slideShapes(): Shape[] {
  try {
    return pageSizes();
  } catch {
    return [
      { name: "16:9", w: 960, h: 540 },
      { name: "16:10", w: 960, h: 600 },
      { name: "4:3", w: 960, h: 720 },
      { name: "1:1", w: 720, h: 720 },
    ];
  }
}

/** The two example slides that say most about a design in a small picture: a large figure and a chart in its accent, else the next two. */
function telling(deck: Deck | null): [number, number] {
  const at = (layout: string, otherwise: number) => {
    const found = deck?.slides.findIndex((slide) => slide.layout === layout) ?? -1;
    return found < 0 ? otherwise : found;
  };
  return [at("big-number", 2), at("chart", 3)];
}

type Size = { w: number; h: number };

/** One design, drawn by the editor's own renderer at the shape of slide chosen: the title slide large, and two of its example slides. */
const DesignCard = memo(function DesignCard({ design, on, tabbable, size, onPick }: { design: Design; on: boolean; tabbable: boolean; size: Size; onPick(name: string): void }) {
  const card = useRef<HTMLButtonElement>(null);
  const near = useInView(card);
  const deck = useDesignDeck(design.name, size, near);
  const about = design.card?.about;
  return (
    <button ref={card} type="button" role="radio" aria-checked={on} aria-label={`${design.name} template`} aria-description={about} tabIndex={tabbable ? 0 : -1} onClick={() => onPick(design.name)} className="nd-design">
      <span className="nd-slides">
        <DeckThumb deck={near ? deck : null} frame="deck" />
        <span>
          {telling(deck).map((index, i) => (
            <DeckThumb key={i} deck={near ? deck : null} index={index} frame="deck" />
          ))}
        </span>
      </span>
      <span className="flex h-8 items-center gap-2 pt-1 text-13">
        <span className="shrink-0 font-medium">{design.name}</span>
        <span className="min-w-0 truncate text-12 text-muted" title={about}>
          {about}
        </span>
      </span>
    </button>
  );
});

/** The arrows go from design to design, whatever group they are in, and pick as they go; Enter on the picked one makes the deck. */
function moveAmong(event: KeyboardEvent<HTMLElement>, onEnter: () => void): void {
  const from = (event.target as HTMLElement).closest<HTMLElement>('[role="radio"]');
  if (!from || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "Enter" && from.getAttribute("aria-checked") === "true") {
    event.preventDefault();
    return onEnter();
  }
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const at = all.indexOf(from);
  let to: HTMLElement | undefined;
  if (event.key === "ArrowRight") to = all[at + 1];
  else if (event.key === "ArrowLeft") to = all[at - 1];
  else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const { top, left } = from.getBoundingClientRect();
    const down = event.key === "ArrowDown";
    const others = (down ? all.slice(at + 1) : all.slice(0, at).reverse()).map((el) => ({ el, box: el.getBoundingClientRect() }));
    const line = others.find(({ box }) => (down ? box.top > top + 1 : box.top < top - 1))?.box.top;
    to = others.filter(({ box }) => line !== undefined && Math.abs(box.top - line) <= 1).sort((a, b) => Math.abs(a.box.left - left) - Math.abs(b.box.left - left))[0]?.el;
  } else return;
  event.preventDefault();
  to?.focus();
  to?.click();
}

interface Props {
  value: string;
  onPick(value: string): void;
  size: Size;
  /** Enter on the design that is picked. */
  onEnter?(): void;
  /** One of the person's own templates is opened to be edited: the window goes. */
  onLeave?(): void;
}

const ignore = () => {};

/**
 * What a deck starts from: the person's own templates (saved from a deck, plain files in the vault) and the built-in designs, as large
 * live pictures. One is picked at a time; `value` is a design's name, or `mine:` and a template's path.
 */
export function TemplateGallery({ value, onPick, size, onEnter = ignore, onLeave = ignore }: Props) {
  const mine = useDecks((s) => s.templates);
  const designs = useDesigns();
  const [problem, setProblem] = useState<string | null>(null);
  const [earlier, setEarlier] = useState(false);
  const { now, old } = useMemo(() => ({ now: designs.filter(({ card }) => !card?.earlier), old: designs.filter(({ card }) => card?.earlier) }), [designs]);
  // The one picked is always in sight, folded away or not.
  const unfolded = earlier || old.some(({ name }) => name === value);
  const list = (label: string, items: readonly Design[]) => (
    <div role="radiogroup" aria-label={label} className="nd-designs">
      {items.map((design) => (
        <DesignCard key={design.name} design={design} on={design.name === value} tabbable={design.name === value} size={size} onPick={onPick} />
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-5" onKeyDown={(event) => moveAmong(event, onEnter)}>
      {mine.length > 0 && (
        <section aria-label="My templates">
          <h3 className="mb-2 text-12 font-medium text-muted">My templates</h3>
          <div role="radiogroup" aria-label="My templates" className="nd-designs">
            {mine.map((info) => {
              const own = `${MINE}${info.path}`;
              return <OwnTemplate key={info.path} info={info} on={value === own} tabbable={value === own} onPick={() => onPick(own)} onLeave={onLeave} failed={setProblem} />;
            })}
          </div>
          {problem && (
            <p role="alert" className="mt-2 text-13 text-danger">
              {problem}
            </p>
          )}
        </section>
      )}
      <section aria-label="Built-in templates">
        {mine.length > 0 && <h3 className="mb-2 text-12 font-medium text-muted">Designs</h3>}
        {list("Template", now)}
        {old.length > 0 && (
          <Button tone="quiet" size="sm" aria-expanded={unfolded} onClick={() => setEarlier(!unfolded)} className="my-3 -ml-2">
            {unfolded ? "Hide earlier designs" : "Show earlier designs"}
          </Button>
        )}
        {unfolded && list("Earlier designs", old)}
      </section>
      {mine.length === 0 && (
        <section aria-label="My templates">
          <p className="text-12 text-muted">To keep a deck’s look here, open it and choose File, Save as template.</p>
        </section>
      )}
    </div>
  );
}
