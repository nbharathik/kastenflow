// The agent a draft asks: which one, whether it is ready and what to know
// about it, its model, and what it is asked.

import { useId, useState } from "react";

import { Dropdown } from "../library/Dropdown";
import { ModelChoice } from "./ModelChoice";
import { Problem } from "./StepFields";
import type { AskStep, Engine, EngineInfo } from "./types";
import { ENGINE_LABELS } from "./words";

interface Props {
  step: AskStep;
  /** Null while they are looked for. */
  engines: readonly EngineInfo[] | null;
  prompt: string;
  problem?: string;
  modelProblem?: string;
  /** Came to choose the model: its list is open. */
  choosing: boolean;
  onChange(step: AskStep): void;
  onPrompt(prompt: string): void;
}

const ENGINES = Object.keys(ENGINE_LABELS) as Engine[];

export function AskFields({ step, engines, prompt, problem, modelProblem, choosing, onChange, onPrompt }: Props) {
  const id = useId();
  // Only at first: another agent's models are not opened by themselves.
  const [came, setCame] = useState(choosing);
  const info = engines?.find((one) => one.engine === step.engine);
  const providers = info?.providers ?? [];
  // One that is gone is still named, so that saving does not change it unseen.
  const named = step.provider && !providers.includes(step.provider) ? [step.provider, ...providers] : providers;
  return (
    <>
      <div role="radiogroup" aria-label="Agent" className="kasten-auto-engines">
        {ENGINES.map((engine) => {
          const ready = engines?.find((one) => one.engine === engine)?.ready;
          return (
            <label key={engine}>
              <input type="radio" name={id} checked={step.engine === engine} onChange={() => (setCame(false), onChange({ kind: "ask", engine }))} />
              <span>{ENGINE_LABELS[engine]}</span>
              {engines && <span className={ready ? "kasten-auto-quiet" : "kasten-auto-warn"}>{ready ? "Ready" : "Not ready"}</span>}
            </label>
          );
        })}
      </div>
      {info?.note && <p className="kasten-auto-hint">{info.note}</p>}
      <div className="kasten-auto-pair">
        {step.engine === "chat" && (
          <div>
            <span aria-hidden="true">Provider</span>
            {/* Another provider has other models. */}
            <Dropdown field label="Provider" value={step.provider ?? ""} options={[{ value: "", label: "The one the chat uses", detail: providers[0] }, ...named.map((name) => ({ value: name, label: name }))]} onChange={(name) => onChange({ kind: "ask", engine: step.engine, provider: name || undefined })} />
          </div>
        )}
        <div>
          <span aria-hidden="true">Model</span>
          <ModelChoice key={step.engine} step={step} info={info} startOpen={came} problem={modelProblem && `${id}-model`} onChange={(model) => onChange({ ...step, model })} />
        </div>
      </div>
      <Problem id={`${id}-model`}>{modelProblem}</Problem>
      <label>
        What it should do
        <textarea className="ui-field" rows={6} aria-invalid={problem !== undefined || undefined} aria-describedby={problem ? `${id}-problem` : undefined} value={prompt} onChange={(event) => onPrompt(event.target.value)} />
      </label>
      <Problem id={`${id}-problem`}>{problem}</Problem>
      <p className="kasten-auto-hint">It reads your notes and proposes changes. It has no web, no shell and no other files.</p>
    </>
  );
}
