// "Customize" on a dashboard: a small popover to turn sections on and off and
// put them in order (drag a row by its grip, or use the arrows), with the usual
// set a click away. `extra` adds actions at the foot, such as hiding a
// project's home, and `lead` what comes before the sections.

import { useRef, useState, type ReactNode } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { IconButton } from "../../ui/Button";
import type { SectionDef } from "./sections";

export interface CustomizeProps<Id extends string> {
  /** What is customized, e.g. "Project home". */
  label: string;
  defs: readonly SectionDef<Id>[];
  sections: readonly Id[];
  defaults: readonly Id[];
  /** A choice that is saved in a file answers when it is; the list shows it at once. */
  onChange(next: Id[]): void | Promise<unknown>;
  extra?: ReactNode;
  /** More ways to change the dashboard, over its sections. */
  lead?: ReactNode;
  /** Where there are two columns: the one each section stands in, and how to put it in the other. */
  columns?: { of(id: Id): "main" | "side"; put(id: Id, column: "main" | "side"): void; moved: boolean; reset(): void };
  /** The words of the button that puts the usual set back. */
  resetLabel?: string;
}

// Loaded when the pointer reaches the button, or with the first click.
const CustomizeMenu = lazyNow(() => import("./CustomizeMenu").then((m) => m.CustomizeMenu));
export const loadCustomize = CustomizeMenu.load;

export function Customize<Id extends string>(props: CustomizeProps<Id>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const label = `Customize ${props.label.toLowerCase()}`;
  // Fetched ahead under the pointer; one that did not come is asked for again, and said, on the press.
  return (
    <span className="relative inline-flex">
      <IconButton ref={button} icon="sliders" label={label} size="sm" active={open} onPointerEnter={() => void loadCustomize().catch(() => {})} onClick={() => setOpen((o) => !o)} />
      {open && <CustomizeMenu {...(props as unknown as CustomizeProps<string>)} anchor={button} onClose={() => setOpen(false)} />}
    </span>
  );
}
