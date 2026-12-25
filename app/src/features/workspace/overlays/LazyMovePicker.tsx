// The "Move to" picker's code loads on demand. A view that files things by
// key (the Inbox) loads it as it opens, and then it is there at once. Until it
// is, a field out of sight takes what is typed and hands it on: the letters
// after M are not lost, and Enter chooses nothing before there is a list.

import { lazy, Suspense, useRef, useState, type ComponentProps } from "react";

import { useShell } from "../../../lib/store";
import type { MovePicker as MovePickerType } from "./MovePicker";

let loaded: typeof MovePickerType | null = null;
let loading: Promise<typeof MovePickerType> | null = null;

/** Loads the picker's code once. */
export function loadMovePicker(): Promise<typeof MovePickerType> {
  loading ??= import("./MovePicker").then(
    (m) => (loaded = m.MovePicker),
    (err: unknown) => {
      // Let the next try load it again.
      loading = null;
      throw err;
    },
  );
  return loading;
}

const Lazy = lazy(() => loadMovePicker().then((component) => ({ default: component })));

export function LazyMovePicker({ path }: Pick<ComponentProps<typeof MovePickerType>, "path">) {
  // Chosen once for each opening: changing it later would start the picker anew.
  const [Picker] = useState(() => loaded);
  const typed = useRef("");
  if (Picker) return <Picker path={path} />;
  return (
    <Suspense fallback={<Listening onType={(text) => (typed.current = text)} />}>
      <Lazy path={path} typed={() => typed.current} />
    </Suspense>
  );
}

function Listening({ onType }: { onType(text: string): void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Move to" aria-busy="true" className="sr-only">
      <input
        autoFocus
        aria-label="Move to"
        onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") useShell.getState().setMoving(null);
        }}
      />
    </div>
  );
}
