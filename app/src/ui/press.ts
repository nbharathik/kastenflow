// Choices that switch as they are pressed, not as they are let go, the way a
// browser's tabs do: the view changes a tenth of a second sooner. The click
// that follows a press is the same choice, so it does nothing more; a click
// without one (the keyboard, a screen reader) chooses as ever.

import { useRef, type MouseEvent, type PointerEvent } from "react";

export function usePress<T>(choose: (value: T) => void) {
  const pressed = useRef<{ value: T } | null>(null);
  return (value: T) => ({
    onPointerDown: (event: PointerEvent) => {
      // A finger may be about to scroll, and the other buttons ask for something else.
      if (event.button !== 0 || event.pointerType === "touch" || event.ctrlKey) return;
      pressed.current = { value };
      choose(value);
    },
    onClick: (event: MouseEvent) => {
      const same = event.detail > 0 && pressed.current !== null && Object.is(pressed.current.value, value);
      pressed.current = null;
      if (!same) choose(value);
    },
  });
}
