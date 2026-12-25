// The gallery of blocks: what can be put into a page or made new, by group,
// with a small drawing of each. Search has the focus and keeps it: typing
// narrows the grid, the arrows walk it, Enter or a click takes the card, so
// one key or one click is the whole way. Pointing at a card shows it larger at
// the side. What needs something turned on first says so there, and goes on
// with the pick once it is on.

import "./gallery.css";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";

import { Button, IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Kbd } from "../../../ui/Kbd";
import { Modal } from "../../../ui/Modal";
import { SearchField } from "../../../ui/SearchField";
import { EmptyState } from "../../../ui/States";
import { Loading } from "../../../ui/Wait";
import { ALL, findItems, groupItems, stepFrom, type Step } from "./arrange";
import { loadSource, type GalleryEntry, type GalleryItem, type GallerySource, type GalleryTarget } from "./sources";

interface Props {
  title: string;
  target: GalleryTarget;
  sources: readonly GallerySource[];
  /** Only items of these kinds; every kind that fits the target otherwise. */
  kinds?: readonly GalleryItem["kind"][];
  /** What Enter does, in a word or two ("Add to page"). */
  verb: string;
  /** Takes the pick instead of the item's own `run`. */
  onPick?(entry: GalleryEntry): void;
  onClose(): void;
}

const STEPS: Record<string, Step> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const KIND_WORDS: Record<GalleryItem["kind"], string> = { widget: "Block", smart: "Smart page", template: "Template" };

const sentence = (err: unknown): string => (err instanceof Error ? err.message : typeof err === "string" ? err : "It could not be read.");

/** The cards side by side, as the style sheet lays them out at this width. */
function columnsOf(grid: HTMLElement | null): number {
  const drawn = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter((part) => part.endsWith("px")).length : 0;
  // Nothing is laid out in a test.
  return drawn || 3;
}

/** The item's drawing (the app's own SVG text, see sources.ts), or its icon. */
function Picture({ item, large = false }: { item: GalleryItem; large?: boolean }) {
  const className = `block-gallery-picture${large ? " is-large" : ""}`;
  if (item.picture) return <span className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: item.picture }} />;
  return (
    <span className={className} aria-hidden="true">
      <Icon name={item.icon} className={large ? "size-8" : "size-6"} strokeWidth={1.5} />
    </span>
  );
}

/** Every source's items, each as soon as it has answered, and the sentences of those that could not. */
function useEntries(sources: readonly GallerySource[]) {
  const [found, setFound] = useState<Record<string, GalleryEntry[]>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed({});
    for (const source of sources) {
      loadSource(source).then(
        (list) => live && setFound((was) => ({ ...was, [source.id]: list })),
        (err: unknown) => live && setFailed((was) => ({ ...was, [source.id]: sentence(err) })),
      );
    }
    return () => {
      live = false;
    };
  }, [sources, attempt]);
  // In the order of the sources, whichever answers first.
  const entries = useMemo(() => sources.flatMap((source) => found[source.id] ?? []), [sources, found]);
  const waiting = sources.some((source) => !(source.id in found) && !(source.id in failed));
  return { entries, waiting, problem: Object.values(failed)[0], retry: () => setAttempt((n) => n + 1) };
}

export function BlockGallery({ title, target, sources, kinds, verb, onPick, onClose }: Props) {
  const { entries, waiting, problem, retry } = useEntries(sources);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(ALL);
  const [chosen, setChosen] = useState<string | null>(null);
  /** The pick that waits for something to be turned on; the side shows it until it is on or let go. */
  const [asking, setAsking] = useState<string | null>(null);
  const [turning, setTurning] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closed = useRef(false);
  const id = useId();
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const offered = useMemo(() => entries.filter((e) => (kinds ? kinds.includes(e.kind) : e.kind !== "widget" || target.insert !== undefined)), [entries, kinds, target]);
  const names = useMemo(() => groupItems(offered).map((g) => g.name), [offered]);
  const searching = query.trim() !== "";
  // A search looks everywhere and lists the closest first, so it has no headings.
  const shown = useMemo(() => (searching ? [{ name: "", items: findItems(offered, query) }] : groupItems(offered).filter((g) => group === ALL || g.name === group)), [offered, searching, query, group]);
  const flat = useMemo(() => shown.flatMap((g) => g.items), [shown]);
  const at = Math.max(0, flat.findIndex((e) => e.key === (asking ?? chosen)));
  const current = flat[at];
  const gate = current?.gate?.(target) ?? null;
  const optionId = (key: string) => `${id}-${key}`;

  const focusSearch = () => body.current?.closest<HTMLElement>(".block-gallery")?.querySelector<HTMLInputElement>(".block-gallery-search input")?.focus();

  const clear = () => {
    setQuery("");
    focusSearch();
  };

  const take = (entry: GalleryEntry) => {
    onClose();
    if (onPick) onPick(entry);
    else void entry.run(target);
  };

  const pick = (entry: GalleryEntry | undefined) => {
    if (!entry) return;
    setChosen(entry.key);
    if (entry.gate?.(target)) setAsking(entry.key);
    else take(entry);
  };

  const turnOn = async () => {
    if (!current || !gate || turning) return;
    setTurning(true);
    const on = await gate.open();
    setTurning(false);
    if (!on || closed.current) return;
    // A card that was picked goes on by itself; from the button alone the gallery stays, with everything in it ready to use.
    if (asking) take(current);
    else focusSearch();
  };

  const letGo = () => {
    setAsking(null);
    focusSearch();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const step = STEPS[event.key];
    if (step) {
      const next = flat[stepFrom(shown.map((g) => g.items.length), columnsOf(list.current?.querySelector(".block-gallery-grid") ?? null), at, step)];
      setAsking(null);
      if (next) {
        setChosen(next.key);
        document.getElementById(optionId(next.key))?.scrollIntoView?.({ block: "nearest" });
      }
    } else if (event.key === "Enter") pick(current);
    else return;
    event.preventDefault();
  };

  return (
    <Modal label={title} className="block-gallery" onClose={onClose}>
      <header className="block-gallery-head">
        <h2>{title}</h2>
        <SearchField
          value={query}
          onChange={(next) => {
            setQuery(next);
            setChosen(null);
            setAsking(null);
          }}
          placeholder="Search blocks"
          className="block-gallery-search"
          input={{
            autoFocus: true,
            role: "combobox",
            "aria-expanded": true,
            "aria-controls": `${id}-list`,
            "aria-autocomplete": "list",
            "aria-activedescendant": current ? optionId(current.key) : undefined,
            onKeyDown: onKey,
          }}
        />
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div ref={body} className="block-gallery-body">
        <nav className="block-gallery-groups" aria-label="Groups">
          {[ALL, ...names].map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={!searching && name === group}
              onClick={() => {
                setGroup(name);
                setQuery("");
                setChosen(null);
                setAsking(null);
                focusSearch();
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="block-gallery-main">
          {problem !== undefined && (
            <div role="alert" className="block-gallery-problem">
              <span>{problem}</span>
              <Button size="sm" onClick={retry}>
                Try again
              </Button>
            </div>
          )}
          <Loading when={waiting && flat.length === 0} label="Reading the blocks" shape="cards">
            {null}
          </Loading>
          {!waiting && flat.length === 0 && problem === undefined && (
            <EmptyState title={searching ? `Nothing matches “${query.trim()}”` : "There is nothing here yet"} action={searching ? { label: "Clear search", run: clear } : undefined} />
          )}
          <div ref={list} id={`${id}-list`} role="listbox" aria-label={title}>
            {shown.map(({ name, items }) => (
              <div key={name} role={name ? "group" : "presentation"} aria-label={name || undefined}>
                {name && <h3 aria-hidden="true">{name}</h3>}
                <div className="block-gallery-grid" role="presentation">
                  {items.map((entry) => (
                    // The focus stays in the search field, which names the current card; so a press must not take it.
                    <div
                      key={entry.key}
                      id={optionId(entry.key)}
                      role="option"
                      aria-selected={entry === current}
                      className="block-gallery-card"
                      onMouseDown={(event) => event.preventDefault()}
                      // Movement, not cards scrolling under a still pointer, chooses.
                      onPointerMove={() => !asking && chosen !== entry.key && setChosen(entry.key)}
                      onClick={() => pick(entry)}
                    >
                      <Picture item={entry} />
                      <span className="block-gallery-name">{entry.name}</span>
                      <span className="block-gallery-line">{entry.summary}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <aside className="block-gallery-side" aria-label="About this block">
          {current && (
            <>
              <Picture item={current} large />
              <h3>{current.name}</h3>
              <p className="block-gallery-kind">{current.source === "smart" && current.group === "Yours" ? "Your template" : KIND_WORDS[current.kind]}</p>
              <p>{current.summary}</p>
              {gate ? (
                <div className="block-gallery-gate">
                  <p>{gate.text}</p>
                  {/* Drawn again as a card is picked, so that it takes the focus then. */}
                  <Button
                    key={asking ?? "shown"}
                    tone="primary"
                    autoFocus={asking !== null}
                    disabled={turning}
                    onClick={() => void turnOn()}
                    onKeyDown={(event) => {
                      if (event.key !== "Escape") return;
                      event.preventDefault();
                      letGo();
                    }}
                  >
                    {gate.label}
                  </Button>
                </div>
              ) : (
                <p className="block-gallery-hint">
                  <Kbd keys="Enter" /> {verb}
                </p>
              )}
            </>
          )}
        </aside>
      </div>
    </Modal>
  );
}
