import { Fragment, type HTMLAttributes, type JSX } from "react";

import type { ImageUrl } from "../../render/index.ts";
import { SlideThumb } from "../filmstrip/SlideThumb.tsx";
import { stopAt, walkOptions } from "../panels/format/roving.ts";
import { type ThemeChoice, isChosen, themeChoices, themeGroups } from "../panels/format/themes.ts";
import { ThemeStrip } from "../panels/format/ThemeStrip.tsx";
import { themeLook } from "../try-look/looks.ts";
import { useTryLook } from "../try-look/useTryLook.tsx";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditor } from "../useEditor.ts";
import { AccentColor, ThemeColors } from "./ThemeColors.tsx";
import { ThemeFonts } from "./ThemeFonts.tsx";
import { ThemeLogo } from "./ThemeLogo.tsx";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

/** A theme's sample slides carry no pictures. */
const NO_PICTURES: ImageUrl = () => undefined;

/** The width a theme card draws its sample slide at. */
const CARD_WIDTH = 124;

/** A theme as its first example slide, its colours and its name. */
function ThemeCard({ choice, on, tabIndex, onPick, tries }: { choice: ThemeChoice; on: boolean; tabIndex: number; onPick(): void; tries: HTMLAttributes<HTMLElement> }): JSX.Element {
  const first = choice.sample?.slides[0];
  return (
    <button type="button" role="option" aria-selected={on} tabIndex={tabIndex} title={choice.about || undefined} className={`ks-btn ks-dg-theme${on ? " is-on" : ""}`} {...tries} onClick={() => !on && onPick()}>
      {choice.sample && first ? (
        <span className="ks-dg-theme-thumb" aria-hidden="true">
          <SlideThumb deck={choice.sample} slide={first} number={1} count={choice.sample.slides.length} width={CARD_WIDTH} imageUrl={NO_PICTURES} />
        </span>
      ) : null}
      <ThemeStrip colors={choice.colors} />
      <span className="ks-dg-theme-line">
        <span>{choice.name}</span>
        {on ? <Icon name="check" size={14} /> : null}
      </span>
    </button>
  );
}

/** The deck's theme: its colours, typefaces and logo, and under them the built-in ones to change to. Each change is made as it is chosen and can be undone. It stands at the side, undimmed, so that the slide shows what is tried. */
export function ThemeDialog({ session, onClose }: DialogProps): JSX.Element {
  const { theme } = useEditor(session).deck;
  const tries = useTryLook(session, (name) => (themeChoices().some((choice) => choice.name === name && isChosen(choice, theme)) ? null : themeLook(name)));
  return (
    <Dialog title="Theme" width={520} side clear onClose={onClose} footer={<TextButton primary onClick={onClose}>Done</TextButton>}>
      <section className="ks-dg-section" aria-label="Colours">
        <h3 className="ks-dg-heading">Colours</h3>
        <AccentColor session={session} theme={theme} />
        <ThemeColors session={session} theme={theme} />
      </section>
      <section className="ks-dg-section" aria-label="Fonts">
        <h3 className="ks-dg-heading">Fonts</h3>
        <ThemeFonts session={session} theme={theme} />
      </section>
      <section className="ks-dg-section" aria-label="Logo">
        <h3 className="ks-dg-heading">Logo</h3>
        <ThemeLogo session={session} theme={theme} />
      </section>
      <section className="ks-dg-section" aria-label="Built-in themes">
        {themeGroups(themeChoices()).map((group) => {
          const chosen = group.choices.findIndex((choice) => isChosen(choice, theme));
          return (
            <Fragment key={group.label}>
              <h3 className="ks-dg-heading">{group.label}</h3>
              <div className="ks-dg-themes" role="listbox" aria-label={group.label} {...tries.list((event) => walkOptions(event, 3))}>
                {group.choices.map((choice, i) => (
                  <ThemeCard key={choice.name} choice={choice} on={i === chosen} tabIndex={stopAt(i, chosen)} tries={tries.option(choice.name)} onPick={() => session.slides.applyTheme(choice.name)} />
                ))}
              </div>
            </Fragment>
          );
        })}
        {tries.said}
        <p className="ks-sp-hint">Switching keeps every slide's words and layout.</p>
      </section>
    </Dialog>
  );
}
