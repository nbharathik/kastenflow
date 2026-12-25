// The panel's tabs: what each is called, for which pages it is there, and
// where its content comes from. Nothing of a tab is loaded or read before it
// is opened.

import { createElement, type ComponentType, type RefObject } from "react";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import type { IconName } from "../../ui/Icon";
import type { HighlightsModel } from "../annotations/use-text-highlights";
import type { CommentsEditor } from "../pages/comments/use-comments";
import { projectOf } from "../projects/panel/open";
import { useWorkspace } from "../workspace/store";
import type { OutlineEditor } from "./outline/page-read";
import type { PanelPage } from "./page-edit";
import type { PanelTab } from "./panel-store";

/** What every tab's content is given. */
export interface PanelTabProps {
  /** The note as the workspace lists it now. */
  note: NoteMeta;
  /** The page's current body, as typed. */
  body: string;
  page: PanelPage;
  /** The page's body element. */
  root: RefObject<HTMLDivElement | null>;
  /** The page's editor, once there is one. */
  editor?: RefObject<(CommentsEditor & OutlineEditor) | null>;
  /** Counts the times the editor became ready. */
  ready: number;
  /** The highlights on a page kept from the web. */
  highlights?: HighlightsModel;
  /** Opens the comments with the keyboard in the field for a new one. */
  onComment: () => void;
}

export interface PanelTabView {
  View: ComponentType<PanelTabProps>;
  /** Reads what the content shows, so that it is drawn once and whole. It waits for this, but not for long. */
  gather?: (client: VaultClient, note: NoteMeta) => Promise<unknown>;
  /** Whether that is here already: then it is drawn at once. */
  gathered?: (client: VaultClient, note: NoteMeta) => boolean;
}

export interface PanelTabEntry {
  id: PanelTab;
  label: string;
  /** Stands for the word where the panel is narrow. */
  icon: IconName;
  /** The pages that have it; every page when left out. */
  shown?: (note: NoteMeta) => boolean;
  load: () => Promise<PanelTabView>;
}

export const PANEL_TABS: readonly PanelTabEntry[] = [
  {
    id: "project",
    label: "Project",
    icon: "project",
    shown: (note) => projectOf(useWorkspace.getState().notes, note) !== undefined,
    load: () =>
      import("../projects/panel/ProjectPanel").then(({ default: ProjectPanel }) => ({
        View: ({ note }: PanelTabProps) => {
          const project = useWorkspace((s) => projectOf(s.notes, note));
          return project ? createElement(ProjectPanel, { project, page: note.path }) : null;
        },
      })),
  },
  {
    id: "details",
    label: "Details",
    icon: "info",
    load: () => import("./DetailsTab").then((m) => m.detailsView),
  },
  {
    id: "history",
    label: "History",
    icon: "history",
    load: () => import("./history/HistoryTab").then((m) => ({ View: m.HistoryTab })),
  },
  {
    id: "comments",
    label: "Comments",
    icon: "chat",
    load: () =>
      import("../pages/comments/CommentsTab").then(({ CommentsTab }) => ({
        View: ({ page, editor, ready, body }: PanelTabProps) => (editor ? createElement(CommentsTab, { client: page.client, path: page.session.path, editor, ready, body }) : null),
      })),
  },
];

/** The tabs a page's panel has, in order. */
export const tabsFor = (note: NoteMeta): PanelTabEntry[] => PANEL_TABS.filter((tab) => tab.shown?.(note) ?? true);
