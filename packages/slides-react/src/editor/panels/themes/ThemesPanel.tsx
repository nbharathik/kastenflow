import type { Deck } from "@kasten-slides/wasm";
import { Fragment, type JSX, useEffect, useRef, useState } from "react";

import type { ImageUrl } from "../../../render/index.ts";
import { SlideThumb } from "../../filmstrip/SlideThumb.tsx";
import { TextButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useEditor } from "../../useEditor.ts";
import { useElementSize } from "../../useElementSize.ts";
import { PanelCommands } from "../../layouts/PanelCommands.tsx";
import type { EditorSession } from "../../session/session.ts";
import { layoutLook, themeLook } from "../../try-look/looks.ts";
import { useTryLook } from "../../try-look/useTryLook.tsx";
import { PanelSection } from "../format/PanelSection.tsx";
import { applyLayout } from "../format/layout.ts";
import { stopAt, walkOptions } from "../format/roving.ts";
import { type ThemeChoice, isChosen, knownThemeChoices, themeChoices, themeGroups, themeNames } from "../format/themes.ts";
import type { PanelProps } from "../format/types.ts";
import { Wireframe } from "../format/Wireframe.tsx";
import { ColorSets } from "./ColorSets.tsx";
import { ProjectLook } from "./ProjectLook.tsx";
import "./themes.css";

/** A theme's sample slides carry no pictures. */
const NO_PICTURES: ImageUrl = () => undefined;

/** The width a theme card draws its sample slide at before it knows how wide the card is. */
const THUMB = 124;

/** A theme's sample title slide, drawn as wide as its card is (the panel can be dragged wider or narrower). */
function ThemeThumb({ sample }: { sample: Deck }): JSX.Element | null {
  const box = useRef<HTMLSpanElement>(null);
  const { w } = useElementSize(box);
  const first = sample.slides[0];
  return (
    <span ref={box} className="ks-th-thumb" aria-hidden="true">
      {first ? <SlideThumb deck={sample} slide={first} number={1} count={sample.slides.length} width={w || THUMB} imageUrl={NO_PICTURES} /> : null}
    </span>
  );
}

/**
 * Some themes as cards, two to a row, so a design and its dark version stand side by side. Each shows itself on the slide under the
 * pointer. Under the row of the one in use are the colours it can have.
 */
function ThemeCards({ session, label, choices, all }: { session: EditorSession; label: string; choices: readonly ThemeChoice[]; all: readonly ThemeChoice[] }): JSX.Element {
  const { theme } = session.deck;
  const chosen = choices.findIndex((choice) => isChosen(choice, theme));
  const own = choices[chosen];
  const tries = useTryLook(session, (name) => (name === own?.name ? null : themeLook(name)));
  const cards = (
    <div className="ks-th-cards" role="listbox" aria-label={label} {...tries.list((event) => walkOptions(event, 2))}>
      {choices.map((choice, i) => {
        const on = i === chosen;
        return (
          <button
            key={choice.name}
            type="button"
            role="option"
            aria-selected={on}
            title={choice.about || undefined}
            tabIndex={stopAt(i, chosen)}
            className={`ks-btn ks-th-card${on ? " is-on" : ""}`}
            {...tries.option(choice.name)}
            onClick={() => !on && session.slides.applyTheme(choice.name)}
          >
            {choice.sample ? <ThemeThumb sample={choice.sample} /> : <span className="ks-th-thumb is-pending" aria-hidden="true" />}
            <span className="ks-th-line">
              <span className="ks-th-name">{choice.name}</span>
              {on ? <Icon name="check" size={14} /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <div className="ks-th-grid">
        {cards}
        {own ? <ColorSets session={session} choices={all} own={own} theme={theme} row={Math.floor(chosen / 2) + 2} /> : null}
      </div>
      {tries.said}
    </>
  );
}

/**
 * Themes and layouts, as Google Slides' side panel has them: every built-in theme as a small drawing of its title slide (picking one
 * restyles the deck and keeps every slide's words), and the layouts of the deck's theme as drawings of where their slots sit.
 */
export function ThemesPanel({ session, ui }: PanelProps): JSX.Element {
  const state = useEditor(session);
  const { deck } = state;
  const { theme } = deck;
  const current = deck.slides.find((slide) => slide.id === state.slideId)?.layout;
  // Drawing every theme's title slide takes a deck for each: the first time, the cards show their names at once and their drawings
  // come a moment later, so opening the panel never waits for them.
  const [choices, setChoices] = useState(() => knownThemeChoices() ?? themeNames());
  useEffect(() => {
    if (knownThemeChoices()) return setChoices(knownThemeChoices()!);
    const timer = window.setTimeout(() => setChoices(themeChoices()), 40);
    return () => window.clearTimeout(timer);
  }, []);
  const tries = useTryLook(session, (name) => layoutLook(session, name));
  const chosenLayout = theme.layouts.findIndex((layout) => layout.name === current);

  return (
    <>
      <PanelSection id="themes" title="Themes">
        {themeGroups(choices).map((group) => (
          <Fragment key={group.label}>
            {group.label === "Themes" ? null : <h4 className="ks-th-group">{group.label}</h4>}
            <ThemeCards session={session} label={group.label} choices={group.choices} all={choices} />
          </Fragment>
        ))}
        <div className="ks-sp-actions">
          <TextButton onClick={() => ui.openDialog("theme")}>Colours, fonts and logo…</TextButton>
        </div>
        {/* The deck's look as a template of your own, and a template put on this deck. */}
        <PanelCommands session={session} ui={ui} ids={["deck.save-template", "deck.apply-template"]} />
        <ProjectLook session={session} />
      </PanelSection>

      <PanelSection id="layouts" title="Layouts">
        <div className="ks-th-grid" role="listbox" aria-label="Layouts" {...tries.list((event) => walkOptions(event, 2))}>
          {theme.layouts.map((layout, i) => {
            const on = layout.name === current;
            return (
              <button
                key={layout.name}
                type="button"
                role="option"
                aria-selected={on}
                tabIndex={stopAt(i, chosenLayout)}
                className={`ks-btn ks-th-card${on ? " is-on" : ""}`}
                {...tries.option(layout.name)}
                onClick={() => applyLayout(session, layout.name)}
              >
                <span className="ks-th-wire" aria-hidden="true">
                  <Wireframe layout={layout} size={deck.size} />
                </span>
                <span className="ks-th-line">
                  <span className="ks-th-name">{layout.label}</span>
                  {on ? <Icon name="check" size={14} /> : null}
                </span>
              </button>
            );
          })}
        </div>
        {tries.said}
        <p className="ks-sp-hint">A layout is applied to the slide shown, or to the slides picked in the filmstrip.</p>
        <PanelCommands session={session} ui={ui} ids={["slide.save-as-layout", "layout.manage"]} />
      </PanelSection>
    </>
  );
}
