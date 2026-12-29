// One file a commit changed, drawn as what it is: a page's text, a deck as
// slides, a diagram or a whiteboard in words. History, a session's story and
// the changes of another computer all draw it with this.

import { Suspense, lazy, useMemo } from "react";

import { isPagePath } from "../../lib/vault/note-name";
import type { ChangedFile, NoteMeta } from "../../lib/vault/types";
import { Wait } from "../../ui/Wait";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { noteDiff } from "./change-words";
import { BoardChange, DiagramChange, PictureChange } from "./DiagramChange";
import { DiffStats, DiffView } from "./DiffView";
import { bodyOf } from "./page-blocks";
import { PageChange } from "./PageChange";
import { ProposalFile, proposalIn } from "./ProposalFile";
import { Pill } from "./ui";

/** A deck a commit changed is drawn as slides. The slides code is large, so it loads with the first one shown. */
const DeckVersions = lazy(() => import("./deck/DeckChange").then((loaded) => ({ default: loaded.DeckVersions })));

interface FileChangeProps {
  file: ChangedFile;
  note: NoteMeta | undefined;
  /** A picture (`x.drawio.svg`) whose diagram (`x.drawio`) changed in the same commit. */
  withSource: boolean;
  /** A page's change line by line (the default), or as the page reads. */
  look?: "lines" | "page";
  /** Without the file's own heading, inside something that names it. */
  bare?: boolean;
}

export function FileChange({ file, note, withSource, look = "lines", bare = false }: FileChangeProps) {
  const openPath = useWorkspace((s) => s.openPath);
  const { lines, details } = useMemo(() => noteDiff(file.path, file.before, file.after), [file]);
  const binary = file.before === null && file.after === null;
  const deck = !binary && file.path.endsWith(".deck");
  // A diagram and a whiteboard are told in words, a diagram's picture in a line: none is read as lines of XML or JSON.
  const diagram = !binary && file.path.endsWith(".drawio");
  const board = !binary && file.path.endsWith(".canvas");
  const picture = !binary && file.path.endsWith(".drawio.svg");
  const proposal = useMemo(() => proposalIn(file.path, file.after ?? file.before), [file]);
  const status = binary || proposal ? null : file.before === null ? "added" : file.after === null ? "removed" : null;
  const textChanged = lines.some((l) => l.kind !== "same");
  return (
    <div className="overflow-hidden rounded-md border border-line bg-canvas">
      {!bare && (
        <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-1 text-12">
          {note ? (
            <button type="button" onClick={() => openPath(file.path)} title={`${file.path}\nOpen this note`} className="min-w-0 truncate font-medium text-accent hover:underline">
              {titleOf(note)}
            </button>
          ) : (
            <span className={`min-w-0 truncate text-muted ${proposal ? "" : "font-mono"}`} title={isPagePath(file.path) ? "This note is no longer here" : undefined}>
              {proposal ? "Proposal" : file.path}
            </span>
          )}
          {status && <Pill>{status}</Pill>}
          <span className="ml-auto" />
          {textChanged && !proposal && !deck && !diagram && !board && !picture && <DiffStats lines={lines} />}
        </div>
      )}
      {details.length > 0 && (
        <p className="border-b border-line px-3 py-1.5 text-13 text-muted last:border-b-0">
          {textChanged ? "Also changed: " : "Changed: "}
          {details.join(", ")}
        </p>
      )}
      {binary ? (
        <p className="px-3 py-2 text-13 text-muted">No text to show for this file.</p>
      ) : proposal ? (
        <ProposalFile proposal={proposal} gone={file.after === null} />
      ) : diagram ? (
        <DiagramChange path={file.path} before={file.before} after={file.after} />
      ) : board ? (
        <BoardChange path={file.path} before={file.before} after={file.after} />
      ) : picture ? (
        <PictureChange withSource={withSource} />
      ) : deck ? (
        <Suspense fallback={<Wait label="Reading the slides" />}>
          <DeckVersions before={file.before} after={file.after} gone="The deck that was removed" bare />
        </Suspense>
      ) : textChanged && look === "page" && isPagePath(file.path) ? (
        <PageChange title={note ? titleOf(note) : file.path} before={bodyOf(file.before)} after={bodyOf(file.after)} lines={lines} />
      ) : textChanged ? (
        <div className="max-h-80 overflow-auto">
          <DiffView lines={lines} mode="unified" context={2} limit={200} label={`Changes to ${file.path}`} />
        </div>
      ) : (
        details.length === 0 && <p className="px-3 py-2 text-13 text-muted">The text did not change.</p>
      )}
    </div>
  );
}
