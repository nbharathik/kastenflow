// One of the views that were added to a project: the view itself, and a menu
// to rename, duplicate or delete it. Every change is saved with the view in
// the project page's `overview` property.

import { useMemo, useRef, useState } from "react";

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { Menu } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { ProjectView } from "../views/ProjectView";

interface Props {
  table: TagView;
  project: NoteMeta;
  onChange(next: TagView): void;
  onDuplicate(): void;
  onDelete(): void;
}

export function TableTab({ table, project, onChange, onDuplicate, onDelete }: Props) {
  const [renaming, setRenaming] = useState(false);
  const rename = (name: string | null) => {
    setRenaming(false);
    if (name && name !== table.name) onChange({ ...table, name });
  };
  const items = useMemo(
    () => [
      { label: "Rename", icon: <Icon name="edit" className="size-4" />, onSelect: () => setRenaming(true) },
      { label: "Duplicate", icon: <Icon name="copy" className="size-4" />, onSelect: onDuplicate },
      "divider" as const,
      { label: "Delete", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: onDelete },
    ],
    [onDuplicate, onDelete],
  );
  return (
    <ProjectView
      project={project}
      view={table}
      onChange={onChange}
      before={renaming ? <Rename name={table.name} onDone={rename} /> : undefined}
      after={
        <Menu label={`Options of ${table.name}`} items={items} buttonClass="ui-icon-btn is-sm">
          <Icon name="more" className="size-4" />
        </Menu>
      }
    />
  );
}

/** The view's name as a field: Enter keeps it, Escape or leaving it keeps the old name. */
function Rename({ name, onDone }: { name: string; onDone(name: string | null): void }) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <input
      ref={field}
      autoFocus
      defaultValue={name}
      aria-label="View name"
      maxLength={60}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => onDone(e.currentTarget.value.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(e.currentTarget.value.trim() || null);
        else if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null);
        }
      }}
      className="h-7 w-56 rounded-md border border-line bg-raised px-2 text-13 outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
    />
  );
}
