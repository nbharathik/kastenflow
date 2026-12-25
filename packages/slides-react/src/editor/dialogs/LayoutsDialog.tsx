import type { JSX } from "react";

import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { applyLibraryLayout, copyOf } from "../layouts/library-ops.ts";
import { useLibrary } from "../layouts/library-state.ts";
import { LibraryPicker } from "../layouts/LibraryPicker.tsx";
import { Wireframe } from "../panels/format/Wireframe.tsx";
import { applyLayout } from "../panels/format/layout.ts";
import { stopAt, walkOptions } from "../panels/format/roving.ts";
import { layoutLook } from "../try-look/looks.ts";
import { useTryLook } from "../try-look/useTryLook.tsx";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditor } from "../useEditor.ts";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

/** The layouts of the theme, drawn as boxes with their names: pick one for the slide. It stands at the side, undimmed, so that the slide shows the one tried. */
export function LayoutsDialog({ session, onClose }: DialogProps): JSX.Element {
  const { deck, slideId } = useEditor(session);
  const current = deck.slides.find((slide) => slide.id === slideId)?.layout;
  const tries = useTryLook(session, (name) => layoutLook(session, name));
  const imageUrl = useImageUrl(session);
  const library = useLibrary(session);
  // The layouts kept for every deck, those apart that this deck has a copy of: they are in the list above.
  const others = { ...library, items: library.items.filter((item) => copyOf(deck, item.entry.id) === undefined) };
  return (
    <Dialog
      title="Layouts"
      width={480}
      side
      clear
      onClose={onClose}
      footer={
        <TextButton onClick={onClose}>Close</TextButton>
      }
    >
      <div className="ks-dg-layouts" role="listbox" aria-label="Layouts" {...tries.list((event) => walkOptions(event, 3))}>
        {deck.theme.layouts.map((layout, i) => {
          const on = layout.name === current;
          return (
            <button
              key={layout.name}
              type="button"
              role="option"
              aria-selected={on}
              tabIndex={stopAt(i, deck.theme.layouts.findIndex((l) => l.name === current))}
              className={`ks-btn ks-dg-layout${on ? " is-on" : ""}`}
              {...(on ? { "data-autofocus": "" } : {})}
              {...tries.option(layout.name)}
              onClick={() => {
                applyLayout(session, layout.name);
                onClose();
              }}
            >
              <span className="ks-dg-thumb">
                <Wireframe layout={layout} size={deck.size} />
                {on ? (
                  <span className="ks-dg-mark" aria-hidden="true">
                    <Icon name="check" size={12} />
                  </span>
                ) : null}
              </span>
              <span className="ks-dg-layout-name">{layout.label}</span>
            </button>
          );
        })}
      </div>
      {others.items.length > 0 ? (
        <LibraryPicker
          deck={deck}
          imageUrl={imageUrl}
          view={others}
          thumbWidth={118}
          onPick={(item) => {
            applyLibraryLayout(session, item.layout);
            onClose();
          }}
        />
      ) : null}
      {tries.said}
    </Dialog>
  );
}
