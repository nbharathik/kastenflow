// The model an agent is asked with: one of those it is known to take, or any
// name typed in. Nothing chosen is the usual one. The built-in chat asks its
// provider which it has, and only once this is opened.

import type { ReactNode } from "react";

import { useChat } from "../chat/store";
import { Dropdown } from "../library/Dropdown";
import { useModels } from "../workspace/views/settings/providers/use-models";
import { modelProblem } from "./draft";
import type { AskStep, EngineInfo } from "./types";
import { MODEL_WORDS, modelName, USUAL_MODEL } from "./words";

interface Props {
  step: AskStep;
  info: EngineInfo | undefined;
  /** Its list is open from the start. */
  startOpen: boolean;
  /** The id of the words that say what is wrong with it. */
  problem?: string;
  onChange(model: string | undefined): void;
}

const Note = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-baseline gap-x-2 border-t border-line px-3 py-2 text-12 text-muted [overflow-wrap:anywhere]">{children}</div>;

export function ModelChoice({ step, info, startOpen, problem, onChange }: Props) {
  const chat = step.engine === "chat";
  // Without a provider of its own, a run asks the first that is ready.
  const name = chat ? (step.provider ?? info?.providers[0]) : undefined;
  const provider = useChat((s) => (name ? s.providers?.find((one) => one.name === name) : undefined));
  const listing = useModels({
    source: name ?? "",
    list: async () => {
      const { providers, loadProviders, ensure } = useChat.getState();
      if (!providers) await loadProviders();
      const found = useChat.getState().providers?.find((one) => one.name === name);
      if (!found) throw new Error(`${name} is not set up on this computer.`);
      return ensure().listProviderModels({ name: found.name, kind: found.kind, baseUrl: found.baseUrl, model: found.model }, null);
    },
  });

  const known = (chat ? listing.models : info?.models) ?? [];
  const value = step.model ?? "";
  const names = value && !known.includes(value) ? [...known, value] : known;
  const usual = chat ? provider?.model : info?.usual;
  return (
    <Dropdown
      field
      label="Model"
      value={value}
      options={[{ value: "", label: USUAL_MODEL, detail: usual ? modelName(step.engine, usual) : undefined }, ...names.map((model) => ({ value: model, label: modelName(step.engine, model), detail: chat ? undefined : MODEL_WORDS.get(model) }))]}
      filterable
      placeholder="Find a model, or type its name"
      free={(typed) => (modelProblem(typed) ? null : `Use “${typed}”`)}
      startOpen={startOpen}
      onOpen={name ? listing.askOnce : undefined}
      problem={problem}
      onChange={(model) => onChange(model || undefined)}
      footer={() =>
        listing.loading ? (
          <Note>
            <span role="status">Asking {name} for its models…</span>
          </Note>
        ) : listing.error ? (
          <Note>
            <span role="alert">{listing.error}</span>
            <button type="button" className="text-accent hover:underline" onClick={() => void listing.ask()}>
              Try again
            </button>
          </Note>
        ) : null
      }
    />
  );
}
