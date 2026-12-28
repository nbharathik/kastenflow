// The frame of an open LaTeX document. What can be done with it stands in the
// row above it, where every view has it: its files, a citation, the AI and
// Build as buttons, the rest under "…". Where there is room for one only, Text
// and PDF take turns there too.

import { useMemo, useRef, type ReactNode } from "react";

import { editorKeys } from "../../features/shortcuts/editor-keys";
import type { MenuEntry } from "../../shell/menu-types";
import { openInEntry } from "../../shell/open-menu";
import { SiblingsMenu } from "../../shell/SiblingsMenu";
import { lineIcon } from "../../ui/glyph";
import { Icon, type IconName } from "../../ui/Icon";
import type { PaneCrumb } from "../../ui/PaneBar";
import { Segmented } from "../../ui/Segmented";
import { ViewFrame } from "../../ui/ViewFrame";
import { knownDocs } from "./docs-cache";
import { LATEX_VIEW } from "./manifest";
import type { Pane } from "./room";
import type { LatexDoc } from "./types";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export interface DocActs {
  files(): void;
  auto(): void;
  build(): void;
  exportPdf(): void;
  /** Opens the check and the zip for a publisher. */
  handIn(): void;
  sync(): void;
  /** Opens the list of references to cite. */
  cite(): void;
  /** Opens the inline AI panel at the caret. */
  ask(): void;
}

interface Props {
  doc: LatexDoc;
  filesOpen: boolean;
  auto: boolean;
  hasPdf: boolean;
  /** Which of text and PDF is shown, where there is room for one only. */
  pane?: Pane;
  onPane(pane: Pane): void;
  act: DocActs;
  children: ReactNode;
}

export function DocFrame({ doc, filesOpen, auto, hasPdf, pane, onPane, act, children }: Props) {
  const now = useRef(act);
  now.current = act;
  const { folder, title, mainPath } = doc;
  const path = useMemo<PaneCrumb[]>(
    () => [
      {
        id: folder,
        label: title,
        siblings: (anchor, onClose) => (
          <SiblingsMenu
            label={`Beside ${title}`}
            items={knownDocs().map((d) => ({ id: d.folder, icon: lineIcon("sigma"), title: d.title, target: { view: LATEX_VIEW, path: d.mainPath } }))}
            current={folder}
            anchor={anchor}
            onClose={onClose}
          />
        ),
      },
    ],
    [folder, title],
  );
  const middle = useMemo(
    () =>
      pane && (
        <Segmented
          label="Show"
          value={pane}
          choices={[
            { value: "text", label: "Text" },
            { value: "pdf", label: "PDF" },
          ]}
          onChange={onPane}
        />
      ),
    [pane, onPane],
  );
  const more = useMemo<MenuEntry[]>(
    () => [
      openInEntry({ view: LATEX_VIEW, path: mainPath }),
      "divider",
      { label: "Show this line in the PDF", icon: icon("pointer"), hint: editorKeys("Ctrl+Alt+J"), disabled: !hasPdf, onSelect: () => now.current.sync() },
      { label: "Export PDF", icon: icon("download"), disabled: !hasPdf, onSelect: () => now.current.exportPdf() },
      { label: "Hand in…", icon: icon("archive"), onSelect: () => now.current.handIn() },
      "divider",
      { label: "Build while I type", icon: icon("refresh"), checked: auto, onSelect: () => now.current.auto() },
    ],
    [mainPath, hasPdf, auto],
  );
  return (
    <ViewFrame
      title={title}
      width="full"
      className="latex-view"
      path={path}
      middle={middle}
      actions={[
        { id: "files", label: "Files", icon: "list", active: filesOpen, onSelect: act.files },
        { id: "cite", label: "Insert a citation", icon: "book", onSelect: act.cite },
        { id: "ask", label: "Ask AI at the cursor", icon: "sparkle", keys: editorKeys("Ctrl+K"), onSelect: act.ask },
        { id: "build", label: "Build", icon: "refresh", text: true, keys: editorKeys("Ctrl+Enter"), onSelect: act.build },
      ]}
      more={more}
    >
      {children}
    </ViewFrame>
  );
}
