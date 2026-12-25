import { type DragEvent, type ReactNode, useState } from "react";

import { DropPreview } from "./DropPreview";
import { kindOf, mayHoldDecks } from "./read-files";
import "./start.css";

interface Props {
  /** Where the decks go: a project's folder; the library when left out. */
  project?: string | null;
  children: ReactNode;
}

/**
 * Round the Slides page: PowerPoint, PDF and Markdown files dropped anywhere on it become decks, after a look at what they would be. A drop
 * with none of these is left to the window (shell/file-drops.ts), which knows what to do with other files.
 */
export function DropDecks({ project = null, children }: Props) {
  const [over, setOver] = useState(false);
  const [dropped, setDropped] = useState<{ key: number; files: readonly File[] } | null>(null);

  // While the dialog is open (a child of this in React's tree) a drop is for nobody: the window would take it as notes or papers.
  const refuse = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  };
  const hold = (event: DragEvent) => {
    if (dropped) return refuse(event);
    if (event.defaultPrevented || !mayHoldDecks(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  const drop = (event: DragEvent) => {
    setOver(false);
    if (dropped) return refuse(event);
    if (event.defaultPrevented) return;
    const files = [...event.dataTransfer.files];
    if (!files.some((file) => kindOf(file.name))) return;
    event.preventDefault();
    setDropped((last) => ({ key: (last?.key ?? 0) + 1, files }));
  };

  return (
    <div
      className="dd-page"
      onDragEnter={hold}
      onDragOver={hold}
      onDragLeave={(event) => {
        // Moving over a part of the page is not leaving it.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={drop}
    >
      {children}
      {over && (
        <div className="dd-over">
          <span role="status">Drop PowerPoint, PDF or Markdown files to make decks</span>
        </div>
      )}
      {dropped && <DropPreview key={dropped.key} files={dropped.files} project={project} onClose={() => setDropped(null)} />}
    </div>
  );
}
