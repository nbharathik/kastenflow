// The first screen, where nothing is open yet: three ways to begin, a
// sentence each. A way that needs a folder shows its form once it is pressed,
// and no other; the example opens at once. Restoring a backup stands quietly
// below, for somebody who comes back on a new computer.

import { useEffect, useRef, type ReactNode } from "react";

import { canBackUp } from "../backup/api";
import { openExample } from "../../lib/example";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";

export type Way = "make" | "open" | "restore";

const WAYS: readonly { id: Way | "look"; icon: IconName; title: string; detail: string }[] = [
  { id: "make", icon: "compose", title: "Make a new folder for my notes", detail: "An empty place to write, kept as plain files on this computer." },
  { id: "open", icon: "folder-open", title: "Open one I have", detail: "Notes from KastenFlow, Obsidian, Logseq or any folder of Markdown files." },
  { id: "look", icon: "eye", title: "Look around first", detail: "An example to try everything in; nothing you do there is kept." },
];

interface Props {
  /** The form that is open; null for the three choices. */
  way: Way | null;
  onWay(way: Way | null): void;
  busy: boolean;
  make: ReactNode;
  open: ReactNode;
  restore: ReactNode;
}

export function FirstScreen({ way, onWay, busy, make, open, restore }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(way);
  // The form's first field, or on the way back the choice it came from, so the keys go on from there.
  useEffect(() => {
    if (was.current === way) return;
    const selector = way ? "input:not([type=radio])" : `[data-way="${was.current}"]`;
    was.current = way;
    box.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [way]);

  if (way) {
    return (
      <div ref={box} className="mt-6">
        <Button tone="quiet" icon="chevron-left" disabled={busy} onClick={() => onWay(null)}>
          Back
        </Button>
        <div className="mt-2 max-w-[520px]">{way === "make" ? make : way === "open" ? open : restore}</div>
      </div>
    );
  }
  return (
    <div ref={box} className="mt-8">
      <div className="kasten-ways">
        {WAYS.map(({ id, icon, title, detail }) => (
          <button key={id} type="button" data-way={id} className="kasten-way" disabled={busy} onClick={() => (id === "look" ? openExample() : onWay(id))}>
            <Icon name={icon} className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="kasten-way-title">{title}</span>
              <span className="kasten-way-detail">{detail}</span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0" />
          </button>
        ))}
      </div>
      {canBackUp() && (
        <Button tone="quiet" size="sm" className="mt-3" data-way="restore" disabled={busy} onClick={() => onWay("restore")}>
          Restore from a backup…
        </Button>
      )}
    </div>
  );
}
