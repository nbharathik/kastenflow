import { DIALOG_OF, type ExportFormat } from "../exporting/choices.ts";
import type { Command } from "./types.ts";

const download = (format: ExportFormat, label: string): Command => ({
  id: `file.export-${format}`,
  label,
  icon: "file-down",
  // One dialog for all of them, opened on this one: it shows what the file will be and has its few choices.
  run: ({ ui }) => ui.openDialog(DIALOG_OF[format]),
});

/** File: what leaves the editor. */
export const fileCommands: Command[] = [
  {
    id: "file.page-setup",
    label: "Page setup…",
    icon: "rectangle-horizontal",
    run: ({ ui }) => ui.openDialog("page"),
  },
  download("pptx", "Microsoft PowerPoint (.pptx)"),
  download("pdf", "PDF document (.pdf)"),
  download("png", "PNG images (.png)"),
  download("markdown", "Markdown outline (.md)"),
  download("html", "Web page (.html)"),
  {
    id: "file.print",
    label: "Print…",
    icon: "printer",
    keys: ["Mod+P"],
    scope: "global",
    run: ({ ui }) => ui.openDialog("export"),
  },
];
