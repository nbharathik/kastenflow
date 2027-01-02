import { type JSX, useMemo, useRef } from "react";

import { SlideThumb, useImageUrl, useThumbDeck } from "../filmstrip/SlideThumb.tsx";
import { stopAt, walkOptions } from "../panels/format/roving.ts";
import type { EditorSession } from "../session/session.ts";
import { useTryLook } from "../try-look/useTryLook.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { EditorUi } from "../ui-state.ts";
import { useEditor } from "../useEditor.ts";
import { useElementSize } from "../useElementSize.ts";
import { applyIdea } from "./apply.ts";
import { BLOCKS } from "./blocks.ts";
import { hasContent } from "./content.ts";
import { designIdeas } from "./ideas.ts";
import "./ideas.css";

/** The width of a small drawing until the panel is measured. */
const WIDTH = 96;
/** What a row of two has beside its drawings: the panel's padding, the gap, and each card's own padding and border. */
const AROUND = 28 + 8 + 2 * 10;

/**
 * Design ideas for the slide on the canvas: other ways to lay out what it holds, each drawn small as it would look, and below them
 * the parts that are ready to put on it (an agenda, steps, a key number ...). One under the pointer or the arrows shows on the slide itself; a click does it, as one step of undo.
 */
export function IdeasPanel({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const state = useEditor(session);
  const imageUrl = useImageUrl(session);
  const deck = useThumbDeck(state.deck);
  const slide = state.deck.slides.find((s) => s.id === state.slideId);
  const ideas = useMemo(() => (slide ? designIdeas(session.core, slide) : []), [session, state.deck, slide]);
  // The slide as it would be is worked out already, for the small drawing.
  const tries = useTryLook(session, (id) => {
    const idea = ideas.find((i) => i.id === id);
    return idea ? { name: idea.label, slide: idea.preview } : null;
  });
  const panel = useRef<HTMLDivElement>(null);
  const room = useElementSize(panel).w;
  const width = room ? Math.max(60, Math.floor((room - AROUND) / 2)) : WIDTH;
  const scale = width / deck.size.w;
  const number = Math.max(1, state.deck.slides.findIndex((s) => s.id === state.slideId) + 1);

  return (
    <div className="ks-ideas" ref={panel}>
      <section aria-label="Layouts for this slide">
        <h3 className="ks-ideas-head">For this slide</h3>
        {ideas.length === 0 ? (
          <p className="ks-ideas-note">
            {slide && hasContent(slide)
              ? "What is on this slide already stands as it should. Ideas come for lists, pictures, dates and figures."
              : "Nothing to rearrange yet. Add a title, some words or a picture, and ideas for how to lay them out appear here."}
          </p>
        ) : (
          <div className="ks-ideas-grid" role="listbox" aria-label="Design ideas" {...tries.list((event) => walkOptions(event, 2))}>
            {ideas.map((idea, i) => (
              <button
                key={idea.id}
                type="button"
                role="option"
                aria-selected={false}
                aria-label={idea.label}
                title={idea.hint}
                tabIndex={stopAt(i, 0)}
                className="ks-btn ks-ideas-item"
                onMouseDown={(event) => event.preventDefault()}
                {...tries.option(idea.id)}
                onClick={() => applyIdea(session, idea)}
              >
                <span className="ks-ideas-thumb">
                  <SlideThumb deck={deck} slide={idea.preview} number={number} count={state.deck.slides.length} width={width} imageUrl={imageUrl} />
                  {idea.gaps?.map((gap) => (
                    <span key={gap.role} className="ks-ideas-gap" aria-hidden="true" style={{ left: gap.x * scale, top: gap.y * scale, width: gap.w * scale, height: gap.h * scale }}>
                      {gap.kind === "image" ? <Icon name="image" size={16} /> : null}
                    </span>
                  ))}
                </span>
                <span className="ks-ideas-name">{idea.label}</span>
              </button>
            ))}
          </div>
        )}
        {tries.said}
      </section>
      <section aria-label="Ready-made parts">
        <h3 className="ks-ideas-head">Ready-made parts</h3>
        <p className="ks-ideas-note">Pick one, write its words and put it on the slide. It has the theme's type and colours.</p>
        <ul className="ks-ideas-blocks">
          {BLOCKS.map((block) => (
            <li key={block.kind}>
              <button type="button" className="ks-btn ks-ideas-block" onMouseDown={(event) => event.preventDefault()} onClick={() => ui.openMake({ kind: "block", block: block.kind })}>
                <span className="ks-ideas-name">{block.label}</span>
                <span className="ks-ideas-sub">{block.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
