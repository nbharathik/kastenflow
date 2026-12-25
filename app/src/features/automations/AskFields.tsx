// The agent a draft asks: which one, whether it is ready and what to know
// about it, its model, and what it is asked.

import { useId } from "react";

import { Problem } from "./StepFields";
import type { Engine, EngineInfo, Step } from "./types";
import { ENGINE_NAMES, opening } from "./words";

type Ask = Extract<Step, { kind: "ask" }>;

interface Props {
  step: Ask;
  /** Null while they are looked for. */
  engines: readonly EngineInfo[] | null;
  prompt: string;
  problem?: string;
  modelProblem?: string;
  onChange(step: Ask): void;
  onPrompt(prompt: string): void;
}

const ENGINES = Object.keys(ENGINE_NAMES) as Engine[];
const nameOf = (engine: Engine, engines: Props["engines"]) => engines?.find((one) => one.engine === engine)?.label ?? opening(ENGINE_NAMES[engine]);

export function AskFields({ step, engines, prompt, problem, modelProblem, onChange, onPrompt }: Props) {
  const id = useId();
  const info = engines?.find((one) => one.engine === step.engine);
  const providers = info?.providers ?? [];
  return (
    <>
      <div role="radiogroup" aria-label="Agent" className="kasten-auto-engines">
        {ENGINES.map((engine) => {
          const ready = engines?.find((one) => one.engine === engine)?.ready;
          return (
            <label key={engine}>
              <input type="radio" name={id} checked={step.engine === engine} onChange={() => onChange({ kind: "ask", engine })} />
              <span>{nameOf(engine, engines)}</span>
              {engines && <span className={ready ? "kasten-auto-quiet" : "kasten-auto-warn"}>{ready ? "Ready" : "Not ready"}</span>}
            </label>
          );
        })}
      </div>
      {info?.note && <p className="kasten-auto-hint">{info.note}</p>}
      <div className="kasten-auto-pair">
        {step.engine === "chat" && (
          <label>
            Provider
            <select className="ui-field" value={step.provider ?? ""} onChange={(event) => onChange({ ...step, provider: event.target.value || undefined })}>
              <option value="">The one the chat uses</option>
              {step.provider && !providers.includes(step.provider) && <option value={step.provider}>{step.provider}</option>}
              {providers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Model
          <input className="ui-field" placeholder="Its own choice" autoComplete="off" spellCheck={false} aria-invalid={modelProblem !== undefined || undefined} aria-describedby={modelProblem ? `${id}-model` : undefined} value={step.model ?? ""} onChange={(event) => onChange({ ...step, model: event.target.value || undefined })} />
        </label>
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
