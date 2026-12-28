// The rows for a whole diagram, the same in its card's menu, on a right-click
// of the card, and in the menu of the open diagram.

import type { NoteMeta } from "../../lib/vault/types";
import { copyLink } from "../../shell/open-menu";
import type { MenuEntry, MenuItem } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { hiddenItem } from "../hidden-from-ai/switch";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { duplicateDiagram, moveDiagram } from "./actions";
import { askDiagramTitle } from "./host-store";
import { projectOfPath, titleOfPath } from "./names";
import { copyPicture, exportPngFile, exportSvg } from "./picture";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** Where the diagram can go: every project but its own, and out of the one it is in. */
function placesFor(path: string, notes: readonly NoteMeta[]): MenuEntry[] {
  const own = projectOfPath(path);
  const to = projects(notes)
    .filter((p) => p.project && p.project !== own)
    .map((p) => ({ id: p.project!, label: p.title, title: p.title, icon: icon("folder"), onSelect: () => void moveDiagram(path, p.project!) }));
  if (!own) return to;
  const out = { id: "", label: "Not in a project", icon: icon("diagram"), onSelect: () => void moveDiagram(path, null) };
  return to.length > 0 ? [...to, "divider", out] : [out];
}

/** Runs what takes the picture out, and says what came of it. */
function take(run: (client: NonNullable<ReturnType<typeof useWorkspace.getState>["client"]>) => Promise<string>): void {
  const { client, toast } = useWorkspace.getState();
  if (client) void run(client).then(toast, (err: unknown) => toast(err instanceof Error ? err.message : String(err), "failed"));
}

/** The ways to take a diagram's picture along. */
export const pictureItems = (path: string): MenuEntry[] => [
  { label: "Copy as image", icon: icon("copy"), onSelect: () => take((c) => copyPicture(c, path).then(() => "Copied the picture")) },
  { label: "Export as SVG", icon: icon("download"), onSelect: () => take((c) => exportSvg(c, path).then((where) => `Saved ${where}`)) },
  { label: "Export as PNG", icon: icon("image"), onSelect: () => take((c) => exportPngFile(c, path).then((where) => `Saved ${where}`)) },
];

/** What shows the diagram in a page, to paste there. */
export const copyEmbedItem = (path: string): MenuItem => ({ label: "Copy embed for a page", icon: icon("link"), hint: "![[…]]", onSelect: () => copyLink(path) });

/** Rename, duplicate, move to a project, take it along, hide from AI. `open`: the diagram is the one in view, so its copy opens too. `pictures`: the ways to take its picture out. */
export function diagramRows(path: string, notes: readonly NoteMeta[], { open = false, pictures = pictureItems(path) } = {}): MenuEntry[] {
  const places = placesFor(path, notes);
  return [
    { label: "Rename…", icon: icon("edit"), onSelect: () => askDiagramTitle(path, titleOfPath(path)) },
    { label: "Duplicate", icon: icon("copy"), onSelect: () => void duplicateDiagram(path, open) },
    ...(places.length > 0 ? [{ label: "Move to project", icon: icon("move-to"), submenu: places }] : []),
    copyEmbedItem(path),
    ...pictures,
    hiddenItem(path, titleOfPath(path)),
  ];
}

export const trashRow = (path: string): MenuItem => ({ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => void useWorkspace.getState().trash(path) });

/** Those, and the way to the trash. */
export const diagramItems = (path: string, notes: readonly NoteMeta[]): MenuEntry[] => [...diagramRows(path, notes), "divider", trashRow(path)];
