// The editor's toolbar: show or hide the files, the document's name, the
// auto-build switch, and Build (Stop while it builds), Export PDF, Hand in and Sync to
// PDF. Every button is named, reachable with Tab, and also in the palette.

import { isMac } from "../../features/shortcuts/keymap";
import { Button, IconButton } from "../../ui/Button";
import { Segmented } from "../../ui/Segmented";
import type { Pane } from "./room";

const MOD = () => (isMac() ? "Cmd" : "Ctrl");

interface Props {
  title: string;
  folder: string;
  filesOpen: boolean;
  auto: boolean;
  building: boolean;
  hasPdf: boolean;
  onFiles(): void;
  onAuto(on: boolean): void;
  onBuild(): void;
  onStop(): void;
  onExport(): void;
  /** Opens the check and the zip for a publisher. */
  onPack?(): void;
  onSync(): void;
  /** Opens the list of references to cite. */
  onCite?(): void;
  /** Opens the inline AI panel at the caret. */
  onAsk?(): void;
  /** Which of text and PDF is shown, where there is room for one only. */
  pane?: Pane;
  onPane?(pane: Pane): void;
}

export function Toolbar({ title, folder, filesOpen, auto, building, hasPdf, onFiles, onAuto, onBuild, onStop, onExport, onPack, onSync, onCite, onAsk, pane, onPane }: Props) {
  return (
    <div className="latex-toolbar" role="toolbar" aria-label="LaTeX document">
      <IconButton icon="sidebar" label={filesOpen ? "Hide the files" : "Show the files"} active={filesOpen} onClick={onFiles} />
      <span className="latex-title" title={folder}>
        {title}
      </span>
      {pane && onPane && (
        <Segmented
          label="Show"
          value={pane}
          choices={[
            { value: "text", label: "Text" },
            { value: "pdf", label: "PDF" },
          ]}
          onChange={onPane}
        />
      )}
      <label className="latex-auto" title="Build a moment after you stop typing">
        <input type="checkbox" role="switch" checked={auto} onChange={(e) => onAuto(e.target.checked)} aria-label="Auto-build" />
        <span className="latex-track" aria-hidden="true" />
        <span className="latex-word">Auto-build</span>
      </label>
      {onCite && (
        <Button icon="book" onClick={onCite} title="Insert a citation from your references">
          <span className="latex-word">Cite</span>
        </Button>
      )}
      {onAsk && (
        <Button icon="wand" onClick={onAsk} title={`Ask AI to write or rewrite at the cursor (${MOD()}+K). Its answer may be wrong: you keep or undo it.`}>
          <span className="latex-word">Ask AI</span>
        </Button>
      )}
      {building && (
        <Button icon="stop" onClick={onStop} title="Stop the build">
          Stop
        </Button>
      )}
      <Button tone="primary" icon="refresh" onClick={onBuild} title={`Build (${MOD()}+Enter)`}>
        Build
      </Button>
      <Button icon="download" disabled={!hasPdf} onClick={onExport} title={hasPdf ? "Keep the PDF in the document's folder" : "Build the document first"}>
        <span className="latex-word">Export PDF</span>
      </Button>
      {onPack && (
        <Button icon="archive" onClick={onPack} title="Check the paper and pack it in one zip for a publisher">
          <span className="latex-word">Hand in…</span>
        </Button>
      )}
      <Button icon="pointer" disabled={!hasPdf} onClick={onSync} title={hasPdf ? "Show the line you are on in the PDF" : "Build the document first"}>
        <span className="latex-word">Sync to PDF</span>
      </Button>
    </div>
  );
}
