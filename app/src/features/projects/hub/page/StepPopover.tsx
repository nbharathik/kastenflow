// "Add a to-do" at a card, a bar or wherever a project has no line of its own
// to type in.

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { AddStep } from "./AddStep";

interface Props {
  folder: string;
  title: string;
  /** The project's element: the line opens under its corner, and has the focus back when it closes. */
  from: HTMLElement | null;
  onClose(): void;
}

const WIDTH = 320;

export function StepPopover({ folder, title, from, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const back = () => {
    close.current();
    from?.focus({ preventScroll: true });
  };
  useEffect(() => {
    // What was typed and not added is not thrown away by a press elsewhere.
    const press = (event: PointerEvent) => {
      const field = box.current?.querySelector("input");
      if (!box.current?.contains(event.target as Node) && !field?.value.trim()) close.current();
    };
    window.addEventListener("pointerdown", press, true);
    return () => window.removeEventListener("pointerdown", press, true);
  }, []);
  const at = from?.getBoundingClientRect();
  const left = Math.max(8, Math.min((at?.left ?? 0) + 16, window.innerWidth - WIDTH - 8));
  const top = Math.max(8, Math.min((at?.top ?? 0) + 40, window.innerHeight - 56));
  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={`Add a to-do to “${title}”`}
      className="kasten-popup kasten-step-popover"
      style={{ left, top, width: WIDTH }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        back();
      }}
    >
      <AddStep folder={folder} title={title} placeholder="Add a to-do" autoFocus onNothing={back} onAdded={back} />
    </div>,
    document.body,
  );
}
