// The choices of each kind of file. A choice about steps is there only for a deck that has some.

import type { Deck } from "@kasten-slides/wasm";
import type { JSX, ReactNode } from "react";

import { hasAnimations } from "../../animation/use.ts";
import type { PngOptions, PngScale } from "../../export/png.ts";
import { pixelsOf } from "../../export/raster.ts";
import { Segmented, Toggle } from "../ui/Fields.tsx";
import { type ExportChoices, type ExportKind, type Sheets, hasCropped, isAway } from "./choices.ts";

interface OptionsProps {
  deck: Deck;
  kind: ExportKind;
  choices: ExportChoices;
  /** How many slides have a sound of the person's voice. */
  voiced: number;
  onChange(choices: ExportChoices): void;
}

function Field({ label, hint, children }: { label: string; hint?: string | undefined; children: ReactNode }): JSX.Element {
  return (
    <div className="ks-dg-field">
      <span className="ks-dg-label">{label}</span>
      {children}
      {hint ? <span className="ks-sp-hint">{hint}</span> : null}
    </div>
  );
}

/** All the slides, or only the one that is open. */
function Slides({ scope, onPick }: { scope: PngOptions["scope"]; onPick(scope: PngOptions["scope"]): void }): JSX.Element {
  return (
    <Field label="Slides">
      <Segmented
        label="Slides"
        value={scope}
        options={[
          { value: "all", label: "All slides", title: "Every slide that is not hidden" },
          { value: "current", label: "This slide", title: "Only the slide being edited" },
        ]}
        onPick={onPick}
      />
    </Field>
  );
}

const SHEETS: { value: Sheets; label: string; title: string }[] = [
  { value: "notes", label: "Slide and notes", title: "One slide to a page with its notes under it" },
  { value: "2", label: "2", title: "Two slides to a page" },
  { value: "3", label: "3", title: "Three slides to a page, with lines to write on" },
  { value: "6", label: "6", title: "Six slides to a page" },
];

const PAGE_STEPS = [
  { value: "final" as const, label: "Once, as it ends", title: "Each slide once, as it ends" },
  { value: "each" as const, label: "A page for each step", title: "A page for every step of a slide that has steps" },
];

const POWERPOINT: Record<ExportChoices["pptx"]["steps"], string> = {
  animate: "One slide with animations, a click for each step.",
  expand: "A slide for every step. It looks the same in every program, and the file has more slides.",
  final: "One slide as it stands after the last click.",
};

/** PowerPoint cannot run a living animation: what one becomes there. */
const LIVING: Record<ExportChoices["pptx"]["animations"], string> = {
  still: "Each animation is one picture, in the colours of the deck.",
  steps: "A slide for each step of an animation, so you can click through it.",
  film: "Each animation plays as a film. Making the films can take a few minutes.",
};

/** Whether what was cropped away of the pictures is cut out of them. */
function Cropped({ on, onChange }: { on: boolean; onChange(on: boolean): void }): JSX.Element {
  return (
    <Field label="" hint={on ? "What was cropped away is not in the file." : "Anyone who has the file can bring back what was cropped away."}>
      <Toggle label="Remove cropped parts" on={on} onChange={onChange} />
    </Field>
  );
}

export function ExportOptions({ deck, kind, choices, voiced, onChange }: OptionsProps): JSX.Element {
  const stepped = deck.slides.some((slide) => !slide.hidden && (slide.steps ?? 0) > 0);
  const away = deck.slides.filter(isAway).length;
  const set = <K extends "pdf" | "handout" | "pptx" | "png" | "html" | "print">(key: K, change: Partial<ExportChoices[K]>): void => onChange({ ...choices, [key]: { ...choices[key], ...change } });
  switch (kind) {
    case "pdf":
      return <>{stepped ? <Field label="Slides with steps"><Segmented label="Slides with steps" value={choices.pdf.steps} options={PAGE_STEPS} onPick={(steps) => set("pdf", { steps })} /></Field> : null}</>;
    case "handout":
      return (
        <Field label="On each page">
          <Segmented label="On each page" value={choices.handout.sheet} options={SHEETS} onPick={(sheet) => set("handout", { sheet })} />
        </Field>
      );
    case "print":
      return (
        <>
          <Field label="On each page">
            <Segmented label="On each page" value={choices.print.sheet} options={[{ value: "slide" as const, label: "Slide", title: "One slide, over the whole page" }, ...SHEETS]} onPick={(sheet) => set("print", { sheet })} />
          </Field>
          {stepped && choices.print.sheet === "slide" ? <Field label="Slides with steps"><Segmented label="Slides with steps" value={choices.print.steps} options={PAGE_STEPS} onPick={(steps) => set("print", { steps })} /></Field> : null}
        </>
      );
    case "pptx":
      return (
        <>
          <Slides scope={choices.pptx.scope} onPick={(scope) => set("pptx", { scope })} />
          {stepped ? (
            <Field label="Slides with steps" hint={POWERPOINT[choices.pptx.steps]}>
              <Segmented
                label="Slides with steps"
                value={choices.pptx.steps}
                options={[
                  { value: "animate", label: "With animations", title: "With animations, a click for each step" },
                  { value: "expand", label: "One slide per step", title: "A slide for every step" },
                  { value: "final", label: "As they end", title: "Each slide once, as it ends" },
                ]}
                onPick={(steps) => set("pptx", { steps })}
              />
            </Field>
          ) : null}
          {hasAnimations(deck.slides) ? (
            <Field label="Living animations" hint={LIVING[choices.pptx.animations]}>
              <Segmented
                label="Living animations"
                value={choices.pptx.animations}
                options={[
                  { value: "still", label: "Picture", title: "One picture of each animation" },
                  { value: "steps", label: "One slide per step", title: "A slide for each step of an animation" },
                  { value: "film", label: "Film", title: "A film of each animation" },
                ]}
                onPick={(animations) => set("pptx", { animations })}
              />
            </Field>
          ) : null}
          <Toggle label="Speaker notes in the file" on={choices.pptx.notes} onChange={(notes) => set("pptx", { notes })} />
          {away > 0 && choices.pptx.scope === "all" ? (
            <Field label="" hint={`${away === 1 ? "One hidden or backup slide" : `${away} hidden or backup slides`} ${choices.pptx.includeHidden ? `${away === 1 ? "goes" : "go"} in the file. Anyone who has it can show ${away === 1 ? "it" : "them"}.` : `${away === 1 ? "stays" : "stay"} out of the file.`}`}>
              <Toggle label="Hidden slides in the file" on={choices.pptx.includeHidden} onChange={(includeHidden) => set("pptx", { includeHidden })} />
            </Field>
          ) : null}
          {hasCropped(deck) ? <Cropped on={choices.pptx.cutCropped} onChange={(cutCropped) => set("pptx", { cutCropped })} /> : null}
        </>
      );
    case "png": {
      const pixels = pixelsOf(deck.size.w, deck.size.h, choices.png.scale);
      const size = (scale: PngScale, words: string) => ({ value: String(scale), label: `${scale}×`, title: `${words}: ${Math.round(deck.size.w * scale)} pixels wide` });
      return (
        <>
          <Slides scope={choices.png.scope} onPick={(scope) => set("png", { scope })} />
          <Field label="Size" hint={pixels ? `${pixels.w} × ${pixels.h} pixels` : undefined}>
            <Segmented label="Size" value={String(choices.png.scale)} options={[size(1, "Small"), size(2, "Large"), size(4, "Very large")]} onPick={(scale) => set("png", { scale: Number(scale) as PngScale })} />
          </Field>
          {stepped ? <Field label="Slides with steps"><Segmented label="Slides with steps" value={choices.png.steps} options={[PAGE_STEPS[0]!, { value: "each", label: "A picture for each step", title: "A picture for every step of a slide that has steps" }]} onPick={(steps) => set("png", { steps })} /></Field> : null}
        </>
      );
    }
    case "html":
      return (
        <>
          <Field label="" hint="With the notes in, anyone who has the file can read them.">
            <Toggle label="Speaker notes in the page" on={choices.html.notes} onChange={(notes) => set("html", { notes })} />
          </Field>
          {hasCropped(deck) ? <Cropped on={choices.html.cutCropped} onChange={(cutCropped) => set("html", { cutCropped })} /> : null}
          {voiced > 0 ? (
            <Field label="" hint={`${voiced === 1 ? "One slide has" : `${voiced} slides have`} a recording. The page plays each with its slide and goes on by itself.`}>
              <Toggle label="Your voice in the page" on={choices.html.voice} onChange={(voice) => set("html", { voice })} />
            </Field>
          ) : null}
        </>
      );
    default:
      return <></>;
  }
}
