// A file dropped where nothing takes it would make the window open that
// file in place of the app. Places that take files (a page, a board) handle
// the drop first; anywhere else Markdown files, an app's export or a folder open in Import,
// a PDF is imported into sources/ and opens in a reader, and other files
// are refused in words. A page in a window of its own has no Import and no
// reader, so what they would take is for the main window.

import { useEffect } from "react";

import { NOTE_TYPES, carriesNotes, importDrop } from "../features/import/carries";
import { carriesPdf, importPdfs, isPdfFile } from "../features/sources/import";
import { inOwnWindow } from "../features/workspace/own-window";
import { useWorkspace } from "../features/workspace/store";

const carriesFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes("Files"));

const wanted = (data: DataTransfer) => carriesPdf(data) || [...(data.items ?? [])].some((item) => item.kind === "file" && NOTE_TYPES.test(item.type));

function take(data: DataTransfer, own: boolean): void {
  const files = [...(data.files ?? [])];
  const notes = carriesNotes(data);
  const pdfs = files.filter(isPdfFile);
  const { toast } = useWorkspace.getState();
  if (own && (notes || pdfs.length > 0)) return toast("Drop this on the main window to bring it in");
  if (notes) return importDrop(data);
  if (pdfs.length > 0) void importPdfs(pdfs);
  const left = files.filter((file) => !isPdfFile(file));
  if (left.length > 0) toast(`${left.length === 1 ? `“${left[0]!.name}” was` : `${left.length} files were`} not kept. Drop ${left.length === 1 ? "it" : "them"} on a page or a whiteboard to keep ${left.length === 1 ? "it" : "them"} there`);
}

/** `own`: this window shows one page and nothing else. */
export function refuseStrayDrop(event: DragEvent, own = inOwnWindow): void {
  if (!carriesFiles(event) || event.defaultPrevented) return;
  event.preventDefault();
  const data = event.dataTransfer;
  if (!data) return;
  if (event.type === "drop") take(data, own);
  else data.dropEffect = !own && wanted(data) ? "copy" : "none";
}

export function useFileDropGuard(): void {
  useEffect(() => {
    // The listener's second argument is the browser's to give, not ours.
    const refuse = (event: DragEvent) => refuseStrayDrop(event);
    window.addEventListener("dragover", refuse);
    window.addEventListener("drop", refuse);
    return () => {
      window.removeEventListener("dragover", refuse);
      window.removeEventListener("drop", refuse);
    };
  }, []);
}
