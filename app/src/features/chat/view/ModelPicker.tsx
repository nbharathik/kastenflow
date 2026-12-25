// The model and how its changes reach the notes, as one quiet control in the
// message box: the model's short name and, only when it is not the default,
// what happens to changes. Its panel has the providers, the model (picked from
// what the provider lists, or typed), the generation settings, what the chat
// used and "Changes".

import { useEffect, useRef, useState } from "react";

import { Popup } from "../../pages/page/Popup";
import { openAgents, openProviders } from "../actions";
import { isAgentProvider } from "../agents/names";
import { chatModelFor } from "../prefs";
import { useChat } from "../store";
import type { ComposerThread } from "../thread";
import type { ChatKind } from "../types";
import { Icon } from "../../../ui/Icon";
import { Words } from "../../../ui/Words";
import { AdvancedPopover } from "./AdvancedPopover";
import { ChangesChoice, useChanges } from "./ChangesChoice";
import { ModelList } from "./ModelList";

export const KIND_LABELS: Record<ChatKind, string> = { anthropic: "Anthropic", openai: "OpenAI-compatible", chatgpt: "ChatGPT plan", cli: "Coding agent" };

/** Asks the model picker of a thread to open, as a failed answer's "Choose
 * model" does. */
const CHOOSE = "kasten:choose-model";
export const chooseModel = (thread: string) => window.dispatchEvent(new CustomEvent<string>(CHOOSE, { detail: thread }));

/** A model's name without the folder it is served from or the day it was made. */
export const shortModel = (model: string): string => model.slice(model.lastIndexOf("/") + 1).replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2}|latest)$/, "") || model;

export function ModelPicker({ thread }: { thread: ComposerThread }) {
  const providers = useChat((s) => s.providers);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const choice = chatModelFor(thread, providers);
  useEffect(() => {
    const ask = (event: Event) => {
      if ((event as CustomEvent<string>).detail === thread.id) setOpen(true);
    };
    window.addEventListener(CHOOSE, ask);
    return () => window.removeEventListener(CHOOSE, ask);
  }, [thread.id]);
  const { held, label: mode } = useChanges(thread, choice?.provider);
  if (!providers?.length || !choice) return null;
  const provider = providers.find((p) => p.name === choice.provider)!;
  // A coding agent has no model list or settings here: it uses its own account, model and limits.
  const agent = isAgentProvider(choice.provider);
  const name = agent ? `Agent: ${choice.provider}` : `Model: ${choice.provider}, ${choice.model}`;

  return (
    <span className="kasten-chat-model">
      <button
        ref={button}
        type="button"
        className="kasten-chat-model-button"
        aria-label={mode ? `${name}. ${mode}` : name}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={[choice.provider, agent ? null : choice.model, mode].filter(Boolean).join(" · ")}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="kasten-chat-model-name">{agent ? choice.provider : shortModel(choice.model)}</span>
        {mode && <span className="kasten-chat-model-mode">{mode}</span>}
        <Icon name="chevron-down" className="size-3" />
      </button>
      {open && (
        <Popup label="Provider and model" anchor={button} onClose={() => setOpen(false)} className="kasten-chat-model-menu">
          {/* This part scrolls; what the chat may change stays in sight under it. */}
          <div className="kasten-chat-model-scroll">
            <div role="radiogroup" aria-label="Provider">
              {providers.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  role="radio"
                  aria-checked={p.name === choice.provider}
                  onClick={() => useChat.getState().choose(thread.id, p.name, null)}
                >
                  <span className="kasten-chat-model-provider">{p.name}</span>
                  <small>{isAgentProvider(p.name) ? (p.hasKey ? "Coding agent · your own account" : "Coding agent · not installed") : `${KIND_LABELS[p.kind]} · ${p.model}`}</small>
                </button>
              ))}
            </div>
            {agent ? (
              <p className="kasten-chat-agent-note">{provider.hasKey ? "Answers with the program on this computer, using its own account, model and limits. It asks before it does anything but use your notes." : "Not found on this computer. Open AI agents in Settings for how to install it."}</p>
            ) : (
              <ModelList
                key={`${choice.provider}|${choice.model}`}
                provider={provider}
                value={choice.model}
                fallback={provider.model}
                onPick={(model) => {
                  useChat.getState().choose(thread.id, choice.provider, model);
                  setOpen(false);
                }}
              />
            )}
            <AdvancedPopover thread={thread} choice={choice} agent={agent} />
          </div>
          <ChangesChoice thread={thread} held={held} agent={agent} />
          <button
            type="button"
            className="kasten-chat-model-manage"
            onClick={() => {
              setOpen(false);
              if (agent) openAgents();
              else openProviders();
            }}
          >
            <Words room="Manage coding agents…">{agent ? "Manage coding agents…" : "Manage AI providers…"}</Words>
          </button>
        </Popup>
      )}
    </span>
  );
}
