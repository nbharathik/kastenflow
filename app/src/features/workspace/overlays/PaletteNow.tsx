// The palette, from the key that opens it. Its code loads after the window's
// start; pressed before it is there, a field stands in for it at once, so
// that what is typed right after the key lands in it. The palette then goes
// on with those words, and closing it leads back to where the key was pressed.

import { useState } from "react";

import { later } from "../../../lib/later";
import { useShell } from "../../../lib/store";
import { Modal } from "../../../ui/Modal";

const code = later(() => import("./Palette").then((m) => m.Palette));

/** Fetches the palette's code ahead of the first press. */
export const loadPalette = code.fetch;

export function PaletteNow() {
  const Palette = code.useCode();
  // Words being composed (Japanese, an accent) would be cut short by another field: they are finished first.
  const [composing, setComposing] = useState(false);
  return Palette && !composing ? <Palette /> : <FieldUntilThen onComposing={setComposing} />;
}

const keep = (paletteQuery: string) => useShell.setState({ paletteQuery });

function FieldUntilThen({ onComposing }: { onComposing(now: boolean): void }) {
  // Not drawn from what is typed: the browser holds the words, the palette reads them when it takes over.
  const [words] = useState(() => useShell.getState().paletteQuery);
  return (
    <Modal plain label="Search and commands" onClose={() => useShell.getState().setPalette(false)} className="kasten-palette">
      <input
        autoFocus
        className="kasten-palette-input"
        placeholder="Search pages, text and commands…"
        aria-label="Search"
        aria-busy="true"
        defaultValue={words}
        onChange={(event) => keep(event.target.value)}
        onCompositionStart={() => onComposing(true)}
        onCompositionEnd={(event) => {
          keep(event.currentTarget.value);
          onComposing(false);
        }}
      />
    </Modal>
  );
}
