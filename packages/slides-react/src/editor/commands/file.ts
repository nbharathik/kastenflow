import { type ExportKind, openExport } from "../export-dialog/choices.ts";
import type { Command } from "./types.ts";

const exporting = (kind: ExportKind, label: string): Command => ({
  id: `file.export-${kind}`,
  label,
  icon: "file-down",
  run: ({ ui }) => openExport(ui, kind),
});

/** File: what leaves the editor. */
export const fileCommands: Command[] = [
  {
    id: "file.page-setup",
    label: "Page setup…",
    icon: "rectangle-horizontal",
    run: ({ ui }) => ui.openDialog("page"),
  },
  { id: "file.export", label: "Export…", icon: "download", run: ({ ui }) => openExport(ui) },
  // Each kind by its own name, for the command palette.
  exporting("pptx", "Export as PowerPoint…"),
  exporting("pdf", "Export as PDF…"),
  exporting("handout", "Export as handout…"),
  exporting("png", "Export as pictures…"),
  exporting("html", "Export as web page…"),
  exporting("markdown", "Export as outline…"),
  {
    id: "file.print",
    label: "Print…",
    icon: "printer",
    keys: ["Mod+P"],
    scope: "global",
    run: ({ ui }) => openExport(ui, "print"),
  },
];
