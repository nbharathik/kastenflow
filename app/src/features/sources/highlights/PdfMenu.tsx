// What can be done with a PDF, the same on the shelf, on its group in the
// Highlights view and under "more" in the reader. What a step needs (the
// dialog, pdf.js, the references) loads when it is chosen.

import { inTauri } from "../../../lib/api";
import { pdfLink } from "../../../lib/kasten-links";
import type { SourceInfo } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon, type IconName } from "../../../ui/Icon";
import { useWorkspace } from "../../workspace/store";
import { useSources } from "../store";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** Opens the small dialog that gives a PDF another title. */
export const renamePdf = (path: string): void => void import("./RenamePdf").then((m) => m.openRenamePdf(path));

export interface PdfMenuExtra {
  /** The reader's own menu: the PDF is open already. */
  open?: boolean;
  /** Entries to stand above the others. */
  before?: MenuEntry[];
}

/** The entries of a PDF's menu. */
export function pdfMenuItems(source: SourceInfo, { open = false, before = [] }: PdfMenuExtra = {}): MenuEntry[] {
  const { path } = source;
  const window = useWorkspace.getState();
  const marks = useSources.getState().highlights[path]?.length ?? source.highlights;
  const place = { view: "highlights" as const, path };
  return [
    ...before,
    ...(before.length > 0 ? ["divider" as const] : []),
    ...(open
      ? []
      : [
          { label: "Open", icon: icon("arrow-up-right"), onSelect: () => window.go(place) },
          { label: "Open beside", icon: icon("split"), onSelect: () => window.go(place, "right") },
          "divider" as const,
        ]),
    { label: "Rename…", icon: icon("edit"), hint: open ? undefined : "F2", onSelect: () => renamePdf(path) },
    { label: "Add to references…", icon: icon("quote"), onSelect: () => void import("../pdf-offer").then((m) => m.paperFromPdf(path)) },
    {
      label: "Gather on a notes page",
      icon: icon("note"),
      // Nothing to gather, or a file of highlights that cannot be read.
      disabled: marks === 0 || Boolean(source.problem),
      onSelect: () => void import("../make-notes").then((m) => m.makeNotes(path)),
    },
    "divider",
    {
      label: "Copy link",
      icon: icon("link"),
      onSelect: () => void navigator.clipboard?.writeText(pdfLink(path, 1)).then(() => window.toast("Copied the link"), () => window.toast("The link could not be copied", "failed")),
    },
    ...(inTauri() ? [{ label: "Show in folder", icon: icon("folder"), onSelect: () => void import("../../workspace/page/page-file").then((m) => m.showInFolder(path)) }] : []),
    { foot: [{ label: "Move to trash", icon: icon("trash"), danger: true, hint: open ? undefined : "Del", onSelect: () => void useSources.getState().trash(path) }] },
  ];
}
