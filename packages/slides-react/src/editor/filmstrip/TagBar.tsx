// Tags at the top of the filmstrip: words that sort slides by topic. A tag picked lists only its slides (the others stay in the deck,
// in their places); the field gives a tag to the slides picked, and a tag's × takes it from them. A deck without tags has no bar: the
// first tag is given from the right-click menu of a slide.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useState } from "react";

import { tagField, useFieldFocus } from "../field-focus.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { hasTag, tagsOf } from "./model.ts";

interface TagBarProps {
  session: EditorSession;
  ui: EditorUi;
  deck: Pick<Deck, "slides">;
  picked: readonly string[];
  only: string | null;
  onOnly(tag: string | null): void;
}

export function TagBar({ session, ui, deck, picked, only, onOnly }: TagBarProps): JSX.Element | null {
  const [adding, setAdding] = useState(false);
  const [word, setWord] = useState("");
  useFieldFocus(ui, [tagField], () => setAdding(true));
  const tags = tagsOf(deck);
  const chosen = deck.slides.filter((slide) => picked.includes(slide.id));
  const add = () => {
    const tag = word.trim();
    if (tag) session.slides.retag([tag], [], [...picked]);
    setWord("");
    setAdding(false);
  };
  if (tags.length === 0 && !adding) return null;
  return (
    <div className="ks-fs-tags" role="toolbar" aria-label="Slide tags">
      {tags.length > 0 ? (
        <button type="button" className="ks-fs-chip" aria-pressed={only === null} onClick={() => onOnly(null)}>
          All
        </button>
      ) : null}
      {tags.map(({ tag, count }) => {
        const on = only !== null && only.toLowerCase() === tag.toLowerCase();
        const removable = chosen.some((slide) => hasTag(slide, tag));
        return (
          <span key={tag} className="ks-fs-chip-wrap">
            <button type="button" className="ks-fs-chip" aria-pressed={on} title={on ? "Show every slide" : `Show only slides tagged ${tag}`} onClick={() => onOnly(on ? null : tag)}>
              {tag} <span className="ks-fs-chip-count">{count}</span>
            </button>
            {removable ? (
              <button type="button" className="ks-fs-chip-x" aria-label={`Take ${tag} from the picked slides`} title="Take from the picked slides" onClick={() => session.slides.retag([], [tag], [...picked])}>
                ×
              </button>
            ) : null}
          </span>
        );
      })}
      {adding ? (
        <input
          className="ks-fs-chip-field"
          aria-label="New tag for the picked slides"
          placeholder="Tag…"
          maxLength={40}
          autoFocus
          value={word}
          onChange={(event) => setWord(event.target.value)}
          onBlur={add}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") add();
            else if (event.key === "Escape") {
              setWord("");
              setAdding(false);
            }
          }}
        />
      ) : (
        <button type="button" className="ks-fs-chip is-add" disabled={picked.length === 0} title="Tag the picked slides" onClick={() => setAdding(true)}>
          + Tag
        </button>
      )}
    </div>
  );
}
