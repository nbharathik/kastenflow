// What the panel offers for a picked animation. How it behaves here is a field of the element, one step of undo for each change; its
// program, its still and its steps are in the file, which other slides may show as well.

import type { AnimationStart, Theme } from "@kasten-slides/wasm";
import type { AnimationInput } from "@kasten-slides/animation/file";
import { type FormEvent, type JSX, useState } from "react";

import { animationOf, clickSteps, type Picture } from "../../../animation/use.ts";
import { Row, TextField } from "../../panels/format/controls.tsx";
import type { EditorSession } from "../../session/session.ts";
import { TextButton } from "../../ui/Button.tsx";
import { NumberField, Segmented, Toggle } from "../../ui/Fields.tsx";
import type { EditorUi } from "../../ui-state.ts";
import { copyForDeck, openFor, patchUse, why } from "../model.ts";
import { momentOf, playHere, showStep, usePlaying } from "../show-step.ts";
import { type OpenFile, useFile } from "../use-file.ts";
import "./animation-panel.css";

export interface AnimationControlsProps {
  session: EditorSession;
  ui: EditorUi;
  element: Picture;
  theme: Theme;
}

const STARTS: { value: AnimationStart; label: string; title: string }[] = [
  { value: "auto", label: "With the slide", title: "It starts as the slide comes" },
  { value: "click", label: "On a click", title: "It starts with a click of its own" },
  { value: "never", label: "Only by hand", title: "It is a picture until somebody plays it" },
];

export function AnimationControls({ session, ui, element }: AnimationControlsProps): JSX.Element {
  const host = session.host.animations;
  const { open, problem, again } = useFile(host, element.src);
  const place = { slideId: session.state.slideId, id: element.id };
  const use = animationOf(element);
  const change = (part: Parameters<typeof patchUse>[2]) => patchUse(session, place, part);
  const fileLoops = open?.file.settings.loop === true;
  return (
    <>
      <div className="ks-an-starts">
        <Segmented<AnimationStart>
          label="Starts"
          value={use.start}
          options={STARTS}
          // A step of the slide that was named for another way to start would hold this one back.
          onPick={(start) => start !== use.start && change({ start: start === "auto" ? null : start, at: null })}
        />
      </div>
      <Toggle label="Loop" on={use.loop ?? fileLoops} onChange={(on) => change({ loop: on === fileLoops ? null : on })} />
      {problem ? (
        <p className="ks-sp-hint is-error" role="alert">
          This animation cannot be opened. {problem}
        </p>
      ) : null}
      {open ? (
        <>
          <Steps open={open} use={use} place={place} onChange={(steps) => change({ steps: steps.length > 0 ? steps : null })} />
          <Values inputs={open.file.settings.inputs ?? []} own={use.values} onChange={(name, value) => change({ values: { [name]: value } })} />
          <Actions session={session} ui={ui} place={place} open={open} onChanged={again} />
        </>
      ) : null}
    </>
  );
}

type Place = { slideId: string; id: string };

function Steps({ open, use, place, onChange }: { open: OpenFile; use: ReturnType<typeof animationOf>; place: Place; onChange(steps: number[]): void }): JSX.Element | null {
  const playing = usePlaying();
  const steps = open.file.settings.steps ?? [];
  if (steps.length < 2) return null;
  const waits = clickSteps(steps);
  const chosen = use.steps.filter((step) => waits.includes(step));
  const shown = playing?.elementId === place.id ? playing.step : undefined;
  const tick = (step: number, on: boolean) => onChange(on ? [...chosen, step].sort((a, b) => a - b) : chosen.filter((other) => other !== step));
  return (
    <div className="ks-sp-field" role="group" aria-label="Steps">
      <div className="ks-sp-inline">
        <span className="ks-sp-label">Steps</span>
        {chosen.length > 0 ? (
          <TextButton className="ks-an-quiet" onClick={() => onChange([])}>
            All in one go
          </TextButton>
        ) : (
          <TextButton className="ks-an-quiet" onClick={() => onChange(waits)}>
            A click for each
          </TextButton>
        )}
      </div>
      <ol className="ks-an-steps">
        {steps.map(({ name }, i) => (
          <li key={i} data-runs-in={!waits.includes(i) || undefined}>
            {waits.includes(i) ? <input type="checkbox" aria-label={`${name}, part of the talk`} title="Part of the talk" checked={chosen.includes(i)} onChange={(event) => tick(i, event.target.checked)} /> : null}
            <button type="button" className="ks-an-step" aria-pressed={shown === i} title={waits.includes(i) ? "Show this step" : "Comes by itself after the one before. Show this step"} onClick={() => showStep(place.id, i, place.slideId)}>
              {name}
            </button>
          </li>
        ))}
      </ol>
      {chosen.length === 0 ? <p className="ks-sp-hint">Plays all in one go.</p> : null}
    </div>
  );
}

const lastOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

function Values({ inputs, own, onChange }: { inputs: readonly AnimationInput[]; own: Record<string, string>; onChange(name: string, value: string | null): void }): JSX.Element | null {
  if (inputs.length === 0) return null;
  return (
    <div className="ks-sp-field" role="group" aria-label="Values on this slide">
      <span className="ks-sp-label">Values on this slide</span>
      {inputs.map(({ name, kind, value, asset, label }) => {
        const words = label ?? name;
        const here = own[name];
        const now = here ?? value ?? "";
        const commit = (next: string) => onChange(name, next === value ? null : next);
        const wide = kind === "table" || now.includes("\n");
        return (
          <div key={name} className="ks-an-value">
            <Row label={words} wide={wide && !asset}>
              {asset !== undefined || kind === "picture" ? (
                <span className="ks-sp-value" title={asset}>
                  {asset ? lastOf(asset) : "In the animation"}
                </span>
              ) : kind === "number" ? (
                <span className="ks-sp-plain">
                  <NumberField label={words} value={now.trim() === "" || !Number.isFinite(Number(now)) ? null : Number(now)} decimals={4} width={88} onCommit={(n) => commit(String(n))} />
                </span>
              ) : (
                <TextField label={words} value={now} multiline={wide} onCommit={commit} />
              )}
            </Row>
            {here !== undefined && asset === undefined ? (
              <TextButton className="ks-an-quiet" aria-label={`Use the file's value for ${words}`} onClick={() => onChange(name, null)}>
                Use the file’s
              </TextButton>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function Actions({ session, ui, place, open, onChanged }: { session: EditorSession; ui: EditorUi; place: Place; open: OpenFile; onChanged(): void }): JSX.Element {
  const { host } = session;
  const { animations } = host;
  const playing = usePlaying();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [prompt, setPrompt] = useState("");
  const here = playing?.elementId === place.id;

  const allow = async () => {
    try {
      await animations?.allow(open.path, open.hash);
      onChanged();
      playHere(place.slideId, place.id);
    } catch (error) {
      host.notify?.(`The animation could not be played. ${why(error)}`, "failed");
    }
  };

  /** The moment that is seen on the slide becomes the picture every list, print and export shows. */
  const keepMoment = async () => {
    const step = playing?.step ?? 0;
    const at = momentOf(place.id) ?? { step, time: open.file.settings.steps?.[step]?.seconds ?? 0 };
    setBusy(true);
    try {
      const { stillOf } = await import("@kasten-slides/animation");
      const { still, settings } = await stillOf(open.file, { at, inputs: open.inputs });
      await animations?.change?.(open.path, { still, settings }, open.hash);
      onChanged();
      host.notify?.("This moment is the picture now.");
    } catch (error) {
      host.notify?.(`The picture could not be changed. ${why(error)}`, "failed");
    } finally {
      setBusy(false);
    }
  };

  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    animations?.ask?.({ prompt: prompt.trim(), path: open.path, slideId: place.slideId, elementIds: [place.id] });
    setPrompt("");
    setAsking(false);
  };

  return (
    <>
      {open.known ? null : (
        <div className="ks-an-unknown">
          <p className="ks-sp-hint">This animation has not been played on this computer yet.</p>
          <TextButton onClick={() => void allow()}>Play</TextButton>
        </div>
      )}
      <div className="ks-an-actions">
        {animations?.change ? (
          <TextButton disabled={!open.known || !here || busy} title={here ? undefined : "Play it on the slide, or pick a step, first"} onClick={() => void keepMoment()}>
            {busy ? "Drawing the picture…" : "Use this moment as the picture"}
          </TextButton>
        ) : null}
        {animations?.ask ? (
          asking ? (
            <form className="ks-an-ask" onSubmit={ask}>
              <input
                className="ks-input"
                aria-label="What to change"
                placeholder="What should be different?"
                autoFocus
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.stopPropagation();
                  setAsking(false);
                }}
              />
              <button type="submit" className="ks-btn ks-text-btn" disabled={!prompt.trim()}>
                Ask
              </button>
            </form>
          ) : (
            <TextButton onClick={() => setAsking(true)}>Ask for a change…</TextButton>
          )
        ) : null}
        {animations?.change ? <TextButton onClick={() => openFor(ui, "animation-code", place)}>Edit the code</TextButton> : null}
        <TextButton onClick={() => openFor(ui, "animation-film", place)}>Save as a film…</TextButton>
        {animations?.create ? (
          <TextButton title="Changes to its code then stay in this deck" onClick={() => void copyForDeck(session, place)}>
            Make a copy for this deck
          </TextButton>
        ) : null}
      </div>
    </>
  );
}
