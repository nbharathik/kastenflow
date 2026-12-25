import type { JSX } from "react";

import { AccessPanel } from "../access/AccessPanel.tsx";
import { BeforePanel } from "../before/BeforePanel.tsx";
import { CommentsPanel } from "../comments/CommentsPanel.tsx";
import { IdeasPanel } from "../ideas/IdeasPanel.tsx";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi, PanelName } from "../ui-state.ts";
import type { IconName } from "../ui/Icon.tsx";
import { HistoryPanel } from "../undo-history/HistoryPanel.tsx";
import { FormatPanel } from "./format/FormatPanel.tsx";
import { StepsPanel } from "./steps/StepsPanel.tsx";
import { ThemesPanel } from "./themes/ThemesPanel.tsx";
import { TransitionsPanel } from "./transitions/TransitionsPanel.tsx";

export interface PanelEntry {
  label: string;
  icon: IconName;
  Panel(props: { session: EditorSession; ui: EditorUi }): JSX.Element | null;
}

/** Every panel at the right. A new one is a name in `PANEL_NAMES` (`ui-state.ts`), which says where it stands in the menu, and a line here. */
export const PANELS: Readonly<Record<PanelName, PanelEntry>> = {
  format: { label: "Format options", icon: "sliders-horizontal", Panel: FormatPanel },
  themes: { label: "Themes", icon: "palette", Panel: ThemesPanel },
  transitions: { label: "Transitions", icon: "film", Panel: TransitionsPanel },
  steps: { label: "Steps", icon: "wand-sparkles", Panel: StepsPanel },
  comments: { label: "Comments", icon: "message-square", Panel: CommentsPanel },
  access: { label: "Accessibility", icon: "eye", Panel: AccessPanel },
  ideas: { label: "Design ideas", icon: "layout-template", Panel: IdeasPanel },
  history: { label: "Undo history", icon: "clock", Panel: HistoryPanel },
  before: { label: "Before you present", icon: "presentation", Panel: BeforePanel },
};
