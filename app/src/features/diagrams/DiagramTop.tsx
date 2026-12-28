// The top of an open diagram: how it stands, its AI tools and all that can be
// done with it. In a tab they are in the row above it (shell/pane-bar.ts), so
// its one name and its one "…" are where every view has them. In the window
// over a page, which has no such row, they are in a row of its own.

import { useMemo, type RefObject } from "react";

import { Menu } from "../../shell/Menu";
import type { MenuEntry } from "../../shell/menu-types";
import { openInEntry } from "../../shell/open-menu";
import { usePaneBar } from "../../shell/pane-bar";
import { starAction } from "../../shell/favourite-item";
import { IconButton } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { useAfter } from "../../ui/Wait";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../hidden-from-ai/store";
import { hiddenItem } from "../hidden-from-ai/switch";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { DiagramAiTools, tidyItems } from "./ai/AiTools";
import { checkWithAi, drawWithAi } from "./ai/actions";
import { copyEmbedItem, diagramRows, trashRow } from "./diagram-items";
import { copyPng, downloadPng, downloadSvg } from "./exports";
import { titleOfPath } from "./names";
import type { DrawioSession, EditorStatus } from "./session";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** How the diagram stands, in a few words. */
export function statusWords(status: EditorStatus | null): string {
  switch (status?.kind) {
    case "loading":
      return "Starting the editor…";
    case "unsaved":
      return "Unsaved changes";
    case "saving":
      return "Saving…";
    case "saved":
      return "Saved";
    case "copy":
      return `Saved as a copy: ${titleOfPath(status.path)}`;
    case "silent":
      return "The editor does not answer";
    case "error":
      return `Not saved: ${status.message}`;
    case "no-picture":
      return `Saved, but not its picture: ${status.message}`;
    default:
      return "";
  }
}

/** Saving is quick: only what waits longer than this is said to be unsaved, as for a page. */
const UNSAVED_MS = 1000;
const Waits = () => (useAfter(UNSAVED_MS) ? "Saving…" : null);

/** In the row above, as quiet as a page's: nothing while it is saved. */
function Standing({ status }: { status: EditorStatus | null }) {
  const words = status?.kind === "unsaved" || status?.kind === "saving" ? <Waits /> : status?.kind === "saved" ? null : statusWords(status);
  return (
    <span role="status" className={`max-w-72 truncate text-12 empty:hidden ${status?.kind === "error" ? "text-danger" : "text-muted"}`}>
      {words}
    </span>
  );
}

/** The ways to take its picture out. The editor (`session`) draws a PNG; the picture kept beside the file is an SVG. */
function pictureRows(path: string, session: RefObject<DrawioSession | null> | null): MenuEntry[] {
  const { client, toast } = useWorkspace.getState();
  const tell = (err: unknown) => toast(err instanceof Error ? err.message : String(err), "failed");
  const saved = (where: string) => toast(`Saved ${where}`);
  const drawn = (take: (open: DrawioSession) => Promise<unknown>) => () => void (session?.current ? take(session.current).catch(tell) : undefined);
  return [
    { label: "Export as SVG", icon: icon("download"), onSelect: () => void downloadSvg(client!, path).then(saved, tell) },
    ...(session
      ? [
          { label: "Export as PNG", icon: icon("image"), onSelect: drawn((open) => downloadPng(client!, path, open).then(saved)) },
          { label: "Copy as image", icon: icon("copy"), onSelect: drawn((open) => copyPng(open).then(() => toast("Copied the picture"))) },
        ]
      : []),
  ];
}

interface Props {
  path: string;
  status: EditorStatus | null;
  session: RefObject<DrawioSession | null>;
  /** The editor is there to draw with. */
  installed: boolean;
  /** Its file could not be read: nothing is asked of AI about it. */
  unopened: boolean;
  /** In a window over a page: close it. */
  onClose?(): void;
  /** There: open the diagram in a tab of its own instead. */
  onOpenInTab?(path: string): void;
}

export function DiagramTop({ path, status, session, installed, unopened, onClose, onOpenInTab }: Props) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const starred = usePrefs((s) => s.favourites.includes(path));
  // The row to hide it says how it stands.
  const hidden = useHiddenFromAi(path);
  const title = titleOfPath(path);
  const canTidy = !unopened && installed && status !== null && status.kind !== "loading" && status.kind !== "silent";
  const pictures = useMemo(() => pictureRows(path, installed ? session : null), [client, path, session, installed]);
  const more = useMemo<MenuEntry[]>(
    () => [
      openInEntry(path),
      ...(unopened ? [] : ["divider" as const, { label: "Check diagram", icon: icon("circle-check"), hint: "with AI", onSelect: () => void checkWithAi({ path, title }) }]),
      ...(canTidy ? [{ label: "Tidy", icon: icon("board"), submenu: tidyItems(session) }] : []),
      "divider",
      ...diagramRows(path, notes, { open: true, pictures }),
      { foot: [trashRow(path)] },
    ],
    [path, title, notes, hidden, pictures, session, unopened, canTidy],
  );
  const aside = useMemo(() => <Standing status={status} />, [status]);
  const inRow = usePaneBar({
    aside,
    actions: [starAction(path, starred), ...(unopened ? [] : [{ id: "ai", label: "Draw with AI", icon: "sparkle" as const, onSelect: () => drawWithAi({ path, title }) }])],
    more,
  });
  if (inRow) return <h1 className="sr-only">{title}</h1>;
  return (
    <div className="flex min-h-11 items-center gap-2 border-b border-line px-3 py-1.5">
      <Icon name="diagram" className="size-4 shrink-0 text-muted" />
      <h1 className="min-w-0 truncate text-14 font-medium">{title}</h1>
      <HiddenMark path={path} />
      <span role="status" aria-live="polite" className={`min-w-0 truncate text-12 ${status?.kind === "error" ? "text-danger" : "text-muted"}`}>
        {statusWords(status)}
      </span>
      <div className="ml-auto flex items-center gap-1">
        {!unopened && <DiagramAiTools diagram={{ path, title }} session={session} canTidy={canTidy} />}
        <Menu label={`Export or copy ${title}`} buttonClass="ui-icon-btn" items={onClose ? [...pictures, "divider", copyEmbedItem(path), hiddenItem(path, title)] : more}>
          <Icon name="more" className="size-[17px]" />
        </Menu>
        {onOpenInTab && <IconButton icon="external" label="Open in a tab" onClick={() => onOpenInTab(path)} />}
        {onClose && <IconButton icon="close" label="Close" onClick={onClose} />}
      </div>
    </div>
  );
}
