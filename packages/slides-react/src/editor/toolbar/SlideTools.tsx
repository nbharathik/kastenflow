import type { JSX } from "react";

import { useUiValue } from "../chrome/useUiValue.ts";
import { SEPARATOR, commandItem } from "../menus/build.ts";
import { layoutItems } from "../menus/items-layout.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import { Group } from "./Group.tsx";
import { CommandButton, MenuButton } from "./ToolButton.tsx";

/**
 * How the slide looks, at the right end of the row: its layout (a list of them), the theme, and other ways to show what it holds, which
 * each open their panel beside the slide. The background and the transition are in the Slide menu.
 */
export function SlideTools({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  // The layout of the slide shown is all the list follows (it is built when it opens).
  useEditorValue(session, (state) => state.deck.slides.find((slide) => slide.id === state.slideId)?.layout ?? "");
  useEditorValue(session, (state) => state.deck.theme);
  const themes = useUiValue(ui, (state) => state.panel === "themes");
  const ideas = useUiValue(ui, (state) => state.panel === "ideas");
  const ctx = { session, ui };
  // The layout designer draws a layout, not a slide of the deck: it has its background and nothing else of the slide's own.
  if (ui.designing) {
    return (
      <Group id="slide">
        <CommandButton id="slide.background" ctx={ctx} label="Background" icon="image" text="Background" />
      </Group>
    );
  }
  return (
    <Group id="slide">
      {/* The deck's own layouts: the list has them first, with their thumbnails; saving one, changing the one in use and managing them are at its end. */}
      <MenuButton
        ui={ui}
        label="Layout"
        icon="layout-template"
        text="Layout"
        items={() => [
          ...layoutItems(ctx),
          SEPARATOR,
          commandItem("slide.layout", ctx),
          commandItem("slide.save-as-layout", ctx),
          commandItem("layout.edit", ctx),
          commandItem("slide.reset-layout", ctx),
          commandItem("layout.manage", ctx),
        ]}
      />
      <CommandButton id="view.themes-panel" ctx={ctx} label="Theme" icon="palette" text="Theme" on={themes} />
      <CommandButton id="view.ideas-panel" ctx={ctx} icon="wand-sparkles" text="Design ideas" on={ideas} />
    </Group>
  );
}
