// How what a chat changes reaches your notes, in the message box and always in
// sight: Ask first, Balanced, Auto or Look only, kept with the thread. The rule
// for all agents (Agent settings, at the side) decides before the first three,
// and the menu says so. A coding agent saves through its own tools and follows
// that rule, so for it there is only the rule and Look only.

import { useRef, useState } from "react";

import { Icon, type IconName } from "../../../ui/Icon";
import { openAgentSettings } from "../../agents/panel/state";
import { MODE_ICONS, MODE_NAMES, MODE_SENTENCES } from "../../agents/policy";
import { useAgentMode } from "../../agents/store";
import { Popup } from "../../pages/page/Popup";
import { isAgentProvider } from "../agents/names";
import { chatModelFor, keepWrites } from "../prefs";
import { useChat } from "../store";
import type { ComposerThread } from "../thread";
import { heldBy, WRITE_CHOICES, writeChoiceOf, type Held, type WriteChoice } from "../writes";

const SAID: Record<Held["by"], Record<Held["mode"], string>> = {
  all: {
    review: "Ask first is set for all agents, so every change waits for you.",
    autonomous: "Auto is on for all agents, so changes are saved as they are made.",
  },
  project: {
    review: "One of your projects is on Ask first, so every change of a chat waits for you.",
    autonomous: "",
  },
};

interface Row {
  choice: WriteChoice;
  label: string;
  icon: IconName;
  says: string;
}

export function ChangesPicker({ thread }: { thread: ComposerThread }) {
  const providers = useChat((s) => s.providers);
  const view = useAgentMode((s) => s.view);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const model = chatModelFor(thread, providers);
  if (!model) return null;

  const agent = isAgentProvider(model.provider);
  const held = agent ? null : heldBy(view);
  const own = writeChoiceOf(thread);
  const mode = view?.active ?? "balanced";
  const rows: readonly Row[] = agent
    ? [{ choice: "ask", label: "Same as all agents", icon: MODE_ICONS[mode], says: `${MODE_NAMES[mode]}: ${MODE_SENTENCES[mode]}` }, ...WRITE_CHOICES.filter((each) => each.choice === "look")]
    : WRITE_CHOICES;
  const picked: WriteChoice = agent && own !== "look" ? "ask" : own;
  const look = picked === "look";
  // What holds: the rule for all agents where it decides, else what was chosen here.
  const holds = look ? WRITE_CHOICES.find((each) => each.choice === "look")! : agent ? { label: MODE_NAMES[mode], icon: MODE_ICONS[mode] } : held ? { label: MODE_NAMES[held.mode], icon: MODE_ICONS[held.mode] } : WRITE_CHOICES.find((each) => each.choice === own)!;

  return (
    <span className="kasten-chat-changes">
      <button ref={button} type="button" className="kasten-chat-changes-button" aria-label={`Changes: ${holds.label}`} title={`Changes: ${holds.label}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((was) => !was)}>
        <Icon name={holds.icon} className="size-4" />
        <span className="kasten-chat-changes-word">{holds.label}</span>
      </button>
      {open && (
        <Popup label="Changes to your notes" anchor={button} onClose={() => setOpen(false)} className="kasten-chat-changes-menu">
          <p className="kasten-chat-menu-title" aria-hidden="true">
            Changes to your notes
          </p>
          {held && !look && <p className="kasten-chat-agent-note">{SAID[held.by][held.mode]}</p>}
          <div role="radiogroup" aria-label="Changes">
            {rows.map(({ choice, label, icon, says }) => (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-label={label}
                aria-checked={picked === choice}
                aria-description={says}
                // The rule decides how changes are made; whether this chat makes any stays the person's to say.
                disabled={held !== null && !look && choice !== "look"}
                onClick={() => {
                  useChat.getState().setWrites(thread.id, choice);
                  if (!agent) keepWrites(choice);
                  setOpen(false);
                }}
              >
                <Icon name={icon} className="size-4" />
                <span>
                  {label}
                  <small>{says}</small>
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="kasten-chat-model-manage"
            onClick={() => {
              setOpen(false);
              openAgentSettings();
            }}
          >
            Agent settings…
          </button>
        </Popup>
      )}
    </span>
  );
}
