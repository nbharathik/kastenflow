// Ask first, Balanced or Auto for all agents: three cards with a sentence each.
// The same in Settings and in the panel at the side.

import "./choice.css";

import { useId } from "react";

import { AGENT_MODES } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { MODE_ICONS, MODE_NAMES, MODE_SENTENCES } from "../policy";
import { useAgentMode } from "../store";

export function ModeCards() {
  const view = useAgentMode((s) => s.view);
  const mode = view?.mode ?? "balanced";
  const name = useId();
  return (
    <div role="radiogroup" aria-label="How much agents may do" className="kasten-mode-cards">
      {AGENT_MODES.map((option) => (
        <label key={option} className="kasten-mode-card" data-checked={mode === option}>
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={mode === option}
            disabled={!view}
            aria-labelledby={`${name}-${option}-name`}
            aria-describedby={`${name}-${option}-sentence`}
            onChange={() => void useAgentMode.getState().setMode(option)}
          />
          <span id={`${name}-${option}-name`} className="kasten-mode-name">
            <Icon name={MODE_ICONS[option]} className="size-4" />
            {MODE_NAMES[option]}
          </span>
          <span id={`${name}-${option}-sentence`} className="kasten-mode-sentence">
            {MODE_SENTENCES[option]}
          </span>
        </label>
      ))}
    </div>
  );
}
