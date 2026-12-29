// What an automation can start from: nothing, or one of the starters, each
// with its name and what it is for. In an empty view and in "New".

import { Icon, type IconName } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { emptyDraft } from "./draft";
import { STARTERS } from "./starters";
import type { Draft } from "./types";

type Pick = (draft: Draft) => void;

function Choice({ icon, title, line, onPick }: { icon: IconName; title: string; line: string; onPick(): void }) {
  return (
    <li>
      <button type="button" className="kasten-auto-starter" onClick={onPick}>
        <Icon name={icon} className="size-4" />
        <span>
          <span className="kasten-auto-starter-title">{title}</span>
          <span className="kasten-auto-starter-line">{line}</span>
        </span>
      </button>
    </li>
  );
}

export function Starters({ onPick }: { onPick: Pick }) {
  return (
    <ul className="kasten-auto-starters" aria-label="What to start from">
      <Choice icon="plus" title="Your own" line="Say when it starts and what it does." onPick={() => onPick(emptyDraft())} />
      {STARTERS.map(({ id, icon, line, draft }) => (
        <Choice key={id} icon={icon} title={draft.title} line={line} onPick={() => onPick(structuredClone(draft))} />
      ))}
    </ul>
  );
}

export function NewDialog({ onPick, onClose }: { onPick: Pick; onClose(): void }) {
  return (
    <Modal label="New automation" onClose={onClose} className="ui-dialog kasten-auto-dialog">
      <h2 className="ui-dialog-title">New automation</h2>
      <Starters onPick={onPick} />
    </Modal>
  );
}
