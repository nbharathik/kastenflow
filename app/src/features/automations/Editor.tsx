// Making or changing an automation without seeing its file: its name, when it
// starts, what it does step by step, and how far it may go. The sentence at
// the top says what that comes to, as it is changed.

import { useEffect, useId, useState } from "react";

import { Button } from "../../ui/Button";
import { Disclosure } from "../../ui/Disclosure";
import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { Menu } from "../../shell/Menu";
import { message } from "../review/store";
import { useWorkspace } from "../workspace/store";
import { projectName } from "./actions";
import { AskFields } from "./AskFields";
import { asks, canMove, isFine, LIMIT_FIELDS, misfit, moved, newStep, problemsOf, STEP_NAMES, stepsFor, tidied, withStep, type StepKind } from "./draft";
import { Problem, STEP_ICONS, StepRow } from "./StepFields";
import type { Automation, Draft, EngineInfo, Step } from "./types";
import { hasNote } from "./when";
import { WhenFields } from "./WhenFields";
import { sentence } from "./words";

interface Props {
  /** What it starts from. */
  draft: Draft;
  /** The file it changes; none for a new one. */
  of?: Pick<Automation, "path" | "hash">;
  /** What the person came for: its list is open. */
  at?: "model";
  onSaved(saved: Automation): void;
  onTry(draft: Draft): void;
  /** Closed without saving, with what was changed in it, if anything was. */
  onClose(unsaved: Draft | null): void;
}

export function Editor({ draft: start, of, at: came, onSaved, onTry, onClose }: Props) {
  const id = useId();
  const client = useWorkspace((s) => s.client);
  const [draft, setDraft] = useState(start);
  // Steps keep their fields, and the focus in them, as they change places.
  const [keys, setKeys] = useState(() => start.steps.map((_, i) => i));
  const [engines, setEngines] = useState<EngineInfo[] | null>(null);
  // What is missing is said once saving was tried, not while it is still being filled in.
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let here = true;
    client?.automationEngines().then(
      (found) => here && setEngines(found),
      (err: unknown) => here && setError(message(err)),
    );
    return () => {
      here = false;
    };
  }, [client]);

  const patch = (part: Partial<Draft>) => setDraft((was) => ({ ...was, ...part }));
  const found = problemsOf(draft);
  const shown = tried ? found : { model: found.model, steps: Object.fromEntries(draft.steps.flatMap((step, i) => (misfit(step, draft.when) ? [[i, found.steps[i]!]] : []))) as Record<number, string>, limits: found.limits };
  const ask = asks(draft);

  const add = (kind: StepKind) => {
    const made = newStep(kind);
    // The first that is ready, so that an agent works as it is added.
    const step: Step = made.kind === "ask" ? { kind: "ask", engine: engines?.find((one) => one.ready)?.engine ?? made.engine } : made;
    const next = withStep(draft, step);
    const key = Math.max(-1, ...keys) + 1;
    setKeys(keys.toSpliced(next.steps.indexOf(step), 0, key));
    setDraft(next);
  };
  const change = (at: number, step: Step) => patch({ steps: draft.steps.map((s, i) => (i === at ? step : s)) });
  const move = (at: number, by: -1 | 1) => {
    setKeys(moved(keys, at, by));
    patch({ steps: moved(draft.steps, at, by) });
  };
  const remove = (at: number) => {
    setKeys(keys.filter((_, i) => i !== at));
    patch({ steps: draft.steps.filter((_, i) => i !== at) });
  };

  /** Runs `then` when nothing is missing, else shows what is and goes to the first of it. */
  const checked = (then: () => void) => {
    setTried(true);
    if (isFine(found)) return then();
    requestAnimationFrame(() => document.getElementById(`${id}-form`)?.querySelector<HTMLElement>("[aria-invalid]")?.focus());
  };
  const save = async () => {
    if (!client || busy) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await client.automationSave(of?.path ?? null, of?.hash ?? null, tidied(draft)));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  const hint = hasNote(draft.when) ? "{{date}} is the day, {{title}} and {{link}} are the note that starts it." : "{{date}} is the day.";
  return (
    <Modal labelledBy={`${id}-title`} onClose={() => onClose(JSON.stringify(draft) === JSON.stringify(start) ? null : draft)} className="kasten-auto-sheet is-editor">
      <header className="kasten-auto-sheet-head">
        <h2 id={`${id}-title`}>{of ? "Edit automation" : "New automation"}</h2>
        <p className="kasten-auto-sentence">{sentence(draft, projectName)}</p>
      </header>
      <form
        id={`${id}-form`}
        className="kasten-auto-sheet-body kasten-auto-form"
        onSubmit={(event) => {
          event.preventDefault();
          checked(() => void save());
        }}
      >
        <label>
          Name
          <input autoFocus={!start.title} className="ui-field" maxLength={120} value={draft.title} aria-invalid={shown.title !== undefined || undefined} aria-describedby={shown.title && `${id}-name`} onChange={(event) => patch({ title: event.target.value })} />
        </label>
        <Problem id={`${id}-name`}>{shown.title}</Problem>

        <WhenFields when={draft.when} problem={shown.when} onChange={(when) => patch({ when })} />

        <section aria-labelledby={`${id}-what`}>
          <h3 id={`${id}-what`}>What it does</h3>
          {draft.steps.length > 0 && (
            <ol className="kasten-auto-steps">
              {draft.steps.map((step, at) => (
                <StepRow
                  key={keys[at]}
                  step={step}
                  place={at + 1}
                  problem={shown.steps[at]}
                  hint={hint}
                  onChange={(next) => change(at, next)}
                  onUp={canMove(draft.steps, at, -1) ? () => move(at, -1) : null}
                  onDown={canMove(draft.steps, at, 1) ? () => move(at, 1) : null}
                  onRemove={() => remove(at)}
                >
                  {step.kind === "ask" && <AskFields step={step} engines={engines} prompt={draft.prompt} problem={shown.prompt} modelProblem={shown.model} choosing={came === "model"} onChange={(next) => change(at, next)} onPrompt={(prompt) => patch({ prompt })} />}
                </StepRow>
              ))}
            </ol>
          )}
          <Problem>{shown.none}</Problem>
          <Menu label="Add a step" align="left" buttonClass="ui-btn" items={stepsFor(draft).map((kind) => ({ label: STEP_NAMES[kind], icon: <Icon name={STEP_ICONS[kind]} className="size-4" />, onSelect: () => add(kind) }))}>
            <Icon name="plus" className="size-4" />
            Add a step
          </Menu>
        </section>

        {!ask && (
          <label className="kasten-auto-check">
            <input type="checkbox" checked={draft.withoutReview} aria-describedby={`${id}-direct`} onChange={(event) => patch({ withoutReview: event.target.checked })} />
            <span>
              Write without asking me
              <span id={`${id}-direct`} className="kasten-auto-hint">
                No model is asked here, so what it writes is what you see in Try it. Undo takes a whole run back.
              </span>
            </span>
          </label>
        )}

        <Disclosure title="Limits" defaultOpen={Object.keys(found.limits).length > 0}>
          <div className="kasten-auto-limits">
            {LIMIT_FIELDS.filter((field) => !field.agent || ask).map(({ key, label, min, max, step }) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  className="ui-field"
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  value={Number.isNaN(draft.limits[key]) ? "" : draft.limits[key]}
                  aria-invalid={shown.limits[key] !== undefined || undefined}
                  onChange={(event) => patch({ limits: { ...draft.limits, [key]: event.target.valueAsNumber } })}
                />
                <Problem>{shown.limits[key]}</Problem>
              </label>
            ))}
          </div>
          <p className="kasten-auto-hint">A run that meets a limit is stopped, and leaves nothing behind.</p>
        </Disclosure>
        {/* Enter in a field saves, as in every form. */}
        <button type="submit" hidden />
      </form>
      {error && (
        <p role="alert" className="kasten-auto-error">
          {error}
        </p>
      )}
      <footer className="kasten-auto-sheet-foot">
        <Button icon="eye" onClick={() => checked(() => onTry(draft))}>
          Try it
        </Button>
        <span className="flex-1" />
        <Button onClick={() => onClose(null)}>Cancel</Button>
        <Button tone="primary" disabled={busy} onClick={() => checked(() => void save())}>
          Save
        </Button>
      </footer>
    </Modal>
  );
}
