// The small form for a widget's parts, made from the table of parts. Every
// change shows in the widget as it is typed; there is nothing to save.

import "./settings.css";

import { useId, useMemo, useState } from "react";

import { FoldBox } from "../../../lib/FoldBox";
import { useWorkspace } from "../../workspace/store";
import { Button, IconButton } from "../../../ui/Button";
import { addPart, movePart, removePart } from "../model/change";
import { read } from "../model/read";
import { infoOf } from "../model/table";
import type { Changes, Part, PartPath } from "../model/types";
import type { WidgetHost } from "../view/host";
import { linesOf } from "../view/lines-of";
import { useSource } from "../view/source";
import { SettingRow } from "./SettingRow";
import { partName } from "./label";
import { orderOf } from "./order";
import { TextInput } from "./inputs";

const partAt = (root: Part | null, path: PartPath): Part | undefined => path.reduce<Part | undefined>((part, i) => part?.parts[i], root ?? undefined);

const samePath = (a: PartPath, b: PartPath): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

/** The part and every part in it, from the top down. */
const flat = (part: Part): Part[] => [part, ...part.parts.flatMap(flat)];

export function WidgetSettings({ source, path, host: outer }: { source: string; path: PartPath; host: WidgetHost }) {
  const { text, host } = useSource(source, outer);
  const root = useMemo(() => read(text).part, [text]);
  const top = partAt(root, path) ?? root;
  const [picked, setPicked] = useState<PartPath>(path);
  const part = partAt(root, picked) ?? top;
  if (!root || !top || !part) return <p className="kasten-w-set-note">These lines are not a widget yet. Put them right as text.</p>;

  const move = (at: Part, by: -1 | 1) => {
    const next = movePart(text, at.path, by);
    if (next === text) return;
    host.replace(next);
    setPicked([...at.path.slice(0, -1), at.path.at(-1)! + by]);
  };
  const remove = (at: Part) => {
    const next = removePart(text, at.path);
    if (next === text) return;
    host.replace(next);
    setPicked(at.path.slice(0, -1));
    const back = () => {
      const now = outer.source();
      // Changed since: the part goes to the end, and what was changed stays.
      const again = now === next ? text : addPart(now, at.path.slice(0, -1), linesOf(at).join("\n"));
      outer.replace(again);
      return again !== now;
    };
    useWorkspace.getState().toast(`${partName(at.kind)} removed`, { label: "Undo", run: back });
  };

  return (
    <div className="kasten-w-set">
      {top.parts.length > 0 && <PartsList parts={flat(top)} depth={top.path.length} picked={part.path} onPick={setPicked} onMove={move} onRemove={remove} last={(at) => at.path.at(-1) === (partAt(root, at.path.slice(0, -1))?.parts.length ?? 0) - 1} />}
      <PartForm key={`${part.path.join(".")}:${part.kind}`} part={part} root={root} change={(changes) => host.change(part.path, changes, { gather: true })} />
    </div>
  );
}

interface PartsListProps {
  parts: readonly Part[];
  depth: number;
  picked: PartPath;
  onPick(path: PartPath): void;
  onMove(part: Part, by: -1 | 1): void;
  onRemove(part: Part): void;
  last(part: Part): boolean;
}

/** The widget's parts to pick from; the picked one's settings stand under the list. */
function PartsList({ parts, depth, picked, onPick, onMove, onRemove, last }: PartsListProps) {
  return (
    <ul className="kasten-w-set-parts" aria-label="Parts">
      {parts.map((part, i) => {
        const name = part.title || partName(part.kind);
        const on = samePath(part.path, picked);
        return (
          <li key={part.path.join(".")} className={on ? "is-picked" : undefined}>
            <button type="button" className="kasten-w-set-part" aria-current={on || undefined} style={{ paddingLeft: 8 + (part.path.length - depth) * 12 }} onClick={() => onPick(part.path)}>
              <span className="truncate">{name}</span>
              {part.title && <span className="kasten-w-set-kind">{partName(part.kind)}</span>}
            </button>
            {i > 0 && (
              <span className="kasten-w-set-tools">
                <IconButton size="sm" icon="chevron-up" label={`Move ${name} up`} disabled={part.path.at(-1) === 0} onClick={() => onMove(part, -1)} />
                <IconButton size="sm" icon="chevron-down" label={`Move ${name} down`} disabled={last(part)} onClick={() => onMove(part, 1)} />
                <IconButton size="sm" icon="close" label={`Remove ${name}`} onClick={() => onRemove(part)} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PartForm({ part, root, change }: { part: Part; root: Part; change(changes: Changes): void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const info = infoOf(part.kind);
  const { first, more } = orderOf(part);
  if (!info) return <p className="kasten-w-set-note">“{part.kind}” is not a part this app knows, so it has no settings here.</p>;
  const row = (key: string) => <SettingRow key={key} part={part} root={root} name={key} info={info.settings[key]!} change={change} />;
  return (
    <FoldBox open={open} className="kasten-w-set-form" role="group" aria-label={`${partName(part.kind)} settings`}>
      <div className="kasten-w-set-row">
        <label htmlFor={id} title={info.title}>
          {part.kind === "text" ? "Words" : "Title"}
        </label>
        <TextInput id={id} value={part.title} onChange={(title) => change({ title })} />
      </div>
      {first.map(row)}
      {more.length > 0 && (
        <Button tone="quiet" size="sm" className="kasten-w-set-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Less" : "More"}
        </Button>
      )}
      {open && <div data-fold-body="" className="kasten-w-set-form">{more.map(row)}</div>}
    </FoldBox>
  );
}
