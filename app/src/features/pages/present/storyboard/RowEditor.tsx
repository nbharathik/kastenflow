import type { StoryEntry } from "@kasten-slides/wasm";
import { type KeyboardEvent, memo, useRef, useState } from "react";

import { FoldBox } from "../../../../lib/FoldBox";
import { Menu } from "../../../../shell/Menu";
import { IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { LayoutPicker } from "./LayoutPicker";
import { Line, placeCaret } from "./Line";
import { type Change, type Row, nameOf } from "./model";
import type { Pictures } from "./pictures";
import { SlidePicture } from "./SlidePicture";
import { WordsEditor } from "./WordsEditor";

/** What can be done with a slide as a whole. */
export interface RowActions {
  /** `field` names what is typed in, so that typing is one step of undo; null for a change of its own. */
  edit(key: string, change: Change, field: string | null): void;
  move(key: string, by: -1 | 1): void;
  merge(key: string): void;
  /** Cuts the evidence so that the block `at` begins the next slide. */
  split(key: string, at: number): void;
  leaveOut(key: string, out: boolean): void;
  /** Goes to the picture of the slide before or after. */
  step(key: string, by: -1 | 1): void;
  current(key: string): void;
}

interface RowEditorProps {
  row: Row;
  index: number;
  count: number;
  /** Its number in the deck, from 1, when it is made into a slide, and how many the deck will have. */
  slide: number;
  slides: number;
  pictures: Pictures | null;
  /** The row the Tab key comes to. */
  current: boolean;
  actions: RowActions;
}

/** The section (or sections) a slide came from, as a line says it. */
function from(entry: StoryEntry): string {
  return entry.sources.map((source) => (source.section ? `${source.title ?? source.page} › ${source.section}` : (source.title ?? source.page))).join(" + ");
}

const notesOf = (entry: StoryEntry): string[] => (entry.notes === undefined || entry.notes === null ? [] : entry.notes.split("\n\n"));

/** One slide of the storyboard: its picture, and beside it the words it is made of, typed in where they stand. */
export const RowEditor = memo(function RowEditor({ row, index, count, slide, slides, pictures, current, actions }: RowEditorProps) {
  const words = useRef<HTMLDivElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  /** The line of the evidence the caret was in last. */
  const at = useRef(0);
  const { entry, leftOut, key } = row;
  const name = nameOf(entry, index);
  const source = from(entry);
  const last = index === count - 1;
  const notes = notesOf(entry);
  const splits = entry.evidence.length > 1;

  /** Goes to a field of this row. */
  const enter = (field: string): boolean => {
    const target = words.current?.querySelector<HTMLElement>(`[data-field="${field}"] [role="textbox"], input[data-field="${field}"]`);
    if (!target) return false;
    if (target instanceof HTMLInputElement) target.focus();
    else placeCaret(target, Number.MAX_SAFE_INTEGER);
    return true;
  };

  // Everywhere in the row, in its fields too.
  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    const mod = event.ctrlKey || event.metaKey;
    if (event.altKey && !mod && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) actions.move(key, event.key === "ArrowUp" ? -1 : 1);
    else if (mod && !event.altKey && !event.shiftKey && event.key === "Enter" && !leftOut) actions.split(key, at.current);
    else return;
    event.preventDefault();
  };
  // On the picture, where nothing is typed.
  const onPictureKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (pressed === "ArrowUp" || pressed === "k") actions.step(key, -1);
    else if (pressed === "ArrowDown" || pressed === "j") actions.step(key, 1);
    else if (event.repeat) return;
    else if (pressed === "m" && !last) actions.merge(key);
    else if (pressed === "x" || pressed === "Delete") actions.leaveOut(key, !leftOut);
    else return;
    event.preventDefault();
  };

  return (
    <li className="sb-row" data-row-key={key} data-out={leftOut || undefined} aria-label={`Slide ${index + 1}: ${name}`} onKeyDown={onKeyDown} onFocus={() => actions.current(key)}>
      <button
        type="button"
        data-sb-picture=""
        tabIndex={current ? 0 : -1}
        className="sb-picture"
        aria-label={`Picture of ${name}`}
        aria-keyshortcuts="ArrowUp ArrowDown Alt+ArrowUp Alt+ArrowDown M X"
        onKeyDown={onPictureKey}
        onClick={() => (leftOut ? actions.leaveOut(key, false) : enter("title"))}
      >
        <SlidePicture pictures={pictures} entry={entry} number={slide + 1} count={slides + 1} />
        <span className="sb-number" aria-hidden="true">
          {index + 1}
        </span>
      </button>
      <div ref={words} className="sb-words">
        <div className="flex items-center gap-2">
          <input
            data-field="title"
            aria-label={`Title of slide ${index + 1}`}
            placeholder="Title"
            value={entry.title}
            disabled={leftOut}
            className="sb-title"
            onChange={(event) => actions.edit(key, { title: event.target.value }, "title")}
            onKeyDown={(event) => {
              if ((event.key !== "Enter" && event.key !== "ArrowDown") || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              enter("point");
            }}
          />
          <span className="sb-actions">
            {!leftOut && <LayoutPicker name={name} entry={entry} pictures={pictures} onPick={(layout) => actions.edit(key, { layout }, null)} />}
            <IconButton icon="chevron-up" label={`Move up: ${name}`} title="Move up (Alt+↑)" size="sm" disabled={index === 0} onClick={() => actions.move(key, -1)} />
            <IconButton icon="chevron-down" label={`Move down: ${name}`} title="Move down (Alt+↓)" size="sm" disabled={last} onClick={() => actions.move(key, 1)} />
            {leftOut ? (
              <IconButton icon="eye" label={`Put back: ${name}`} title="Put back" size="sm" onClick={() => actions.leaveOut(key, false)} />
            ) : (
              <Menu
                label={`More for ${name}`}
                buttonClass="ui-icon-btn is-sm"
                items={[
                  // The line the cursor was in last starts the next slide.
                  { label: "Split at the cursor", icon: <Icon name="split" className="size-4" />, hint: "Ctrl+Enter", disabled: !splits, onSelect: () => actions.split(key, at.current) },
                  { label: "Merge with the next slide", icon: <Icon name="stack" className="size-4" />, hint: "M", disabled: last, onSelect: () => actions.merge(key) },
                  { label: "Leave out", icon: <Icon name="eye-off" className="size-4" />, hint: "X", onSelect: () => actions.leaveOut(key, true) },
                ]}
              >
                <Icon name="more" className="size-4" />
              </Menu>
            )}
          </span>
        </div>
        {leftOut ? (
          <p className="text-12 text-muted">Left out: no slide is made of this one.</p>
        ) : (
          <>
            <div data-field="point">
              <Line
                className="is-point"
                label={`Point of slide ${index + 1}`}
                placeholder="The point, in one sentence"
                value={entry.point ?? ""}
                onChange={(point) => actions.edit(key, { point }, "point")}
                onEnter={() => void enter("evidence")}
                onLeave={(by) => enter(by < 0 ? "title" : "evidence")}
              />
            </div>
            <div data-field="evidence">
              <WordsEditor
                blocks={entry.evidence}
                label={`Evidence of slide ${index + 1}`}
                placeholder="Add a line"
                onAt={(line) => {
                  at.current = line;
                }}
                onAbove={() => enter("point")}
                onChange={(evidence, typed) => actions.edit(key, { evidence }, typed === null ? null : `evidence ${typed}`)}
              />
            </div>
            <FoldBox open={notesOpen}>
            <div className="sb-foot">
              <button type="button" className="sb-notes" aria-expanded={notesOpen} aria-label={`Notes of slide ${index + 1}`} onClick={() => setNotesOpen(!notesOpen)}>
                <Icon name="chevron" className={`size-3 ${notesOpen ? "rotate-90" : ""}`} />
                {notes.length > 0 ? "What you say" : "Add what you say"}
              </button>
              <span className="min-w-0 truncate" title={source}>
                {source ? `From ${source}` : "Not from the page"}
              </span>
            </div>
            {notesOpen && (
              <div data-fold-body="" data-field="notes" className="sb-said">
                <WordsEditor blocks={notes} first="words" label={`Notes of slide ${index + 1}`} placeholder="What you say on this slide" onChange={(blocks, typed) => actions.edit(key, { notes: blocks.join("\n\n") }, typed === null ? null : `notes ${typed}`)} />
              </div>
            )}
            </FoldBox>
          </>
        )}
      </div>
    </li>
  );
});
