// The layouts a slide can have, each as this slide would look in it. The one the content asks for is picked until the person picks another.

import type { StoryEntry } from "@kasten-slides/wasm";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { IconButton } from "../../../../ui/Button";
import { Popup } from "../../page/Popup";
import type { Pictures } from "./pictures";
import { SlidePicture } from "./SlidePicture";

/** The layouts a storyboard offers; the others of a theme are for the editor. */
export const LAYOUTS: readonly { value: string; label: string }[] = [
  { value: "", label: "Automatic" },
  { value: "title-body", label: "Title and body" },
  { value: "title-only", label: "Title only" },
  { value: "section", label: "Section" },
];

interface LayoutPickerProps {
  name: string;
  entry: StoryEntry;
  pictures: Pictures | null;
  onPick(layout: string): void;
}

export function LayoutPicker({ name, entry, pictures, onPick }: LayoutPickerProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  // Low in the list, the choices would open below its edge.
  useEffect(() => {
    if (open) choicesRef.current?.closest(".sb-layouts")?.scrollIntoView?.({ block: "nearest" });
  }, [open]);
  const chosen = entry.layout ?? "";
  const choices = useMemo(() => LAYOUTS.map((layout) => ({ ...layout, entry: { ...entry, layout: layout.value } })), [entry]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <span className="relative">
      <IconButton ref={button} icon="layout" size="sm" label={`Layout: ${name}`} title="Layout" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Popup label={`Layout: ${name}`} anchor={button} onClose={() => setOpen(false)} className="sb-layouts">
          <div ref={choicesRef} role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2" onKeyDown={onKeyDown}>
            {choices.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={choice.value === chosen}
                className="sb-layout"
                onClick={() => {
                  onPick(choice.value);
                  setOpen(false);
                }}
              >
                <SlidePicture pictures={pictures} entry={choice.entry} number={2} count={2} />
                <span>{choice.label}</span>
              </button>
            ))}
          </div>
        </Popup>
      )}
    </span>
  );
}
