// A file dropped where nothing takes it would make the window open that
// file in place of the app. Places that take files (a page, a board) handle
// the drop first; anywhere else Markdown files, an app's export or a folder open in Import,
// a PDF is imported into sources/ and opens in a reader, and other files
// are refused.

import { useEffect } from "react";

import { NOTE_TYPES, carriesNotes, importDrop } from "../features/import/carries";
import { carriesPdf, importPdfs, isPdfFile } from "../features/sources/import";

const carriesFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes("Files"));

export function refuseStrayDrop(event: DragEvent): void {
  if (!carriesFiles(event) || event.defaultPrevented) return;
  event.preventDefault();
  const data = event.dataTransfer;
  if (event.type === "drop" && data && carriesNotes(data)) return importDrop(data);
  const files = event.type === "drop" ? [...(data?.files ?? [])] : [];
  // Dropped with a PDF, another file is named as left out.
  if (files.some(isPdfFile)) void importPdfs(files);
  if (event.type === "dragover" && data) data.dropEffect = carriesPdf(data) || [...(data.items ?? [])].some((item) => item.kind === "file" && NOTE_TYPES.test(item.type)) ? "copy" : "none";
}

export function useFileDropGuard(): void {
  useEffect(() => {
    window.addEventListener("dragover", refuseStrayDrop);
    window.addEventListener("drop", refuseStrayDrop);
    return () => {
      window.removeEventListener("dragover", refuseStrayDrop);
      window.removeEventListener("drop", refuseStrayDrop);
    };
  }, []);
}
