import { useEffect, useMemo, useRef, useState } from "react";

import type { DiagramFile } from "../../lib/vault/types";
import { Menu } from "../../shell/Menu";
import { IconButton } from "../../ui/Button";
import type { MenuEntry } from "../../shell/menu-types";
import { Icon, type IconName } from "../../ui/Icon";
import { ErrorState } from "../../ui/States";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../hidden-from-ai/store";
import { hiddenItem } from "../hidden-from-ai/switch";
import { Wait } from "../../ui/Wait";
import { takeDiagramPlace, usePlaceRequests } from "../workspace/place-requests";
import { useWorkspace } from "../workspace/store";
import { DiagramImage } from "./DiagramImage";
import { DrawioFrame } from "./DrawioFrame";
import { InstallNotice } from "./InstallNotice";
import { SilentNotice } from "./SilentNotice";
import { DiagramAiTools } from "./ai/AiTools";
import { useReloadOnChange } from "./ai/reload";
import { copyEmbedItem, diagramItems } from "./diagram-items";
import { useDiagramEditor } from "./editor";
import { copyPng, downloadPng, downloadSvg } from "./exports";
import { titleOfPath } from "./names";
import type { EditorUi } from "./protocol";
import type { DrawioSession, EditorStatus } from "./session";
import { diagramChanged, onDiagramChanged, onDiagramMoved, useDiagrams } from "./store";
import { notWhole } from "./whole";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The line beside the title: how the diagram stands. */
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

interface EditorProps {
  path: string;
  /** The session now writes another file (a copy, after a conflict): the tab follows it. */
  onMoved?(path: string): void;
  /** In a modal: close it. */
  onClose?(): void;
  /** In a modal: open the diagram in a tab of its own instead. */
  onOpenInTab?(path: string): void;
  ui?: EditorUi;
}

/** A diagram in the editor, with its title, how it stands, and the ways to take it out. The editor itself is an optional
 * download: while it is not installed the picture is shown, with the offer to install it. */
export function DiagramEditor({ path, onMoved, onClose, onOpenInTab, ui }: EditorProps) {
  const client = useWorkspace((s) => s.client);
  const info = useDiagramEditor((s) => s.info);
  const notes = useWorkspace((s) => s.notes);
  const [file, setFile] = useState<DiagramFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<EditorStatus | null>(null);
  const session = useRef<DrawioSession | null>(null);
  // The file the editor is writing: the one asked for, or the copy a conflict made, which the tab follows.
  const current = useRef("");
  // The one last asked for and read.
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (!info) void useDiagramEditor.getState().refresh();
  }, [info]);

  useEffect(() => {
    if (!client) return;
    // The tab is shown again, or has followed the editor to its copy: the editor has the diagram, with what is not saved yet and its undo.
    if (path === asked.current || path === current.current) {
      asked.current = path;
      return;
    }
    let gone = false;
    setFile(null);
    setProblem(null);
    setStatus(null);
    client.diagram(path).then(
      (read) => {
        if (gone) return;
        asked.current = path;
        current.current = read.path;
        setFile(read);
      },
      (err) => {
        if (!gone) setProblem(message(err));
      },
    );
    return () => {
      gone = true;
    };
  }, [client, path]);

  // Renamed or moved here: the editor goes on with it where it is now, and the tab follows (DiagramEditor is asked for the new path next).
  useEffect(() => {
    return onDiagramMoved((from, to) => {
      if (from !== current.current) return;
      current.current = to;
      session.current?.movedTo(to);
    });
  }, []);

  // A new diagram made "from a template" asks for the editor's dialog once the editor is ready.
  const wantsTemplates = useDiagrams((s) => s.templateFor === current.current && current.current !== "");
  useEffect(() => {
    if (status?.kind !== "ready" || !wantsTemplates) return;
    useDiagrams.setState({ templateFor: null });
    session.current?.showTemplates();
  }, [status, wantsTemplates]);

  // A search hit goes to its box, in an editor that is open already or as soon as it is ready.
  const goTo = usePlaceRequests((s) => s.diagram?.path === current.current && current.current !== "" ? s.diagram : null);
  useEffect(() => {
    if (!goTo || !session.current) return;
    const place = takeDiagramPlace(goTo.path);
    if (place) session.current.show(place);
  }, [goTo, status]);

  const tell = (err: unknown) => useWorkspace.getState().toast(message(err), "failed");
  const shown = current.current || file?.path || path;
  const title = titleOfPath(shown);
  // Drawn again when it is hidden or shown, for the row in its menu.
  useHiddenFromAi(shown);
  const installed = info?.installed ?? false;
  const broken = useMemo(() => (file ? notWhole(file.xml) : null), [file]);
  const unopened = problem ?? broken;

  /** Reads the file again and starts the editor on it afresh. Only for an editor that shows nothing yet: what is drawn in it goes with it. */
  const asking = useRef(path);
  asking.current = path;
  const startAgain = () => {
    setFile(null);
    setProblem(null);
    setStatus(null);
    const mine = <T,>(use: (value: T) => void) => (value: T) => void (asking.current === path && use(value));
    client?.diagram(shown).then(mine(setFile), mine((err) => setProblem(message(err))));
  };
  // A file that could not be opened is looked at again when it changes: a sync may only now have brought the rest of it.
  const again = useRef(startAgain);
  again.current = startAgain;
  useEffect(() => {
    if (!unopened) return;
    return onDiagramChanged((changed) => {
      if (changed === shown) again.current();
    });
  }, [unopened, shown]);

  // A change applied from the chat while this editor is open: loaded when nothing here is unsaved, else the person is told.
  useReloadOnChange({
    client,
    session,
    onLoaded: () => useWorkspace.getState().toast(`“${title}” changed, and the editor now shows it.`),
    onKept: () => useWorkspace.getState().toast(`“${title}” changed elsewhere. Your unsaved edits are kept, and saving puts them in a copy beside it.`),
  });

  const icon = (name: IconName) => <Icon name={name} className="size-4" />;
  const saved = (where: string) => useWorkspace.getState().toast(`Saved ${where}`);
  const pictures: MenuEntry[] = [
    { label: "Export as SVG", icon: icon("download"), onSelect: () => void downloadSvg(client!, shown).then(saved, tell) },
    ...(installed
      ? [
          { label: "Export as PNG", icon: icon("image"), onSelect: () => void (session.current ? downloadPng(client!, shown, session.current).then(saved, tell) : Promise.resolve()) },
          { label: "Copy as image", icon: icon("copy"), onSelect: () => void (session.current ? copyPng(session.current).then(() => useWorkspace.getState().toast("Copied the picture"), tell) : Promise.resolve()) },
        ]
      : []),
  ];

  return (
    <div className="kasten-diagram-editor">
      <div className="flex min-h-11 items-center gap-2 border-b border-line px-3 py-1.5">
        <Icon name="diagram" className="size-4 shrink-0 text-muted" />
        <h1 className="min-w-0 truncate text-14 font-medium">{title}</h1>
        <HiddenMark path={shown} />
        <span role="status" aria-live="polite" className={`min-w-0 truncate text-12 ${status?.kind === "error" ? "text-danger" : "text-muted"}`}>
          {statusWords(status)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {!unopened && <DiagramAiTools diagram={{ path: shown, title }} session={session} canTidy={installed && status !== null && status.kind !== "loading" && status.kind !== "silent"} />}
          <Menu
            label={`Export or copy ${title}`}
            buttonClass="ui-icon-btn"
            items={onClose ? [...pictures, "divider", copyEmbedItem(shown), hiddenItem(shown, title)] : diagramItems(shown, notes, { open: true, pictures: [...pictures, hiddenItem(shown, title)] })}
          >
            <Icon name="more" className="size-[17px]" />
          </Menu>
          {onOpenInTab && <IconButton icon="open" label="Open in a tab" onClick={() => onOpenInTab(shown)} />}
          {onClose && <IconButton icon="close" label="Close" onClick={onClose} />}
        </div>
      </div>
      {!installed && <InstallNotice className="m-3" />}
      {status?.kind === "silent" && <SilentNotice started={status.started} onAgain={startAgain} />}
      <div className="kasten-diagram-stage">
        {unopened ? (
          <ErrorState title="This diagram cannot be opened" message={unopened} onRetry={startAgain} />
        ) : !file ? (
          <Wait view label="Opening the diagram" onCancel={onClose} />
        ) : installed ? (
          <DrawioFrame
            file={file}
            title={`${title}: diagram editor`}
            ui={ui}
            onSession={(next) => {
              session.current = next;
            }}
            onStatus={(next) => {
              setStatus(next);
              if (next.kind === "saved") diagramChanged(current.current);
            }}
            onMoved={(copy) => {
              current.current = copy;
              onMoved?.(copy);
            }}
          />
        ) : (
          <div className="grid h-full place-items-center overflow-auto p-6">
            <DiagramImage path={file.path} alt={title} className="kasten-diagram-picture" fallback={<p className="text-14 text-muted">This diagram has no picture yet. Install the editor to draw it.</p>} />
          </div>
        )}
      </div>
    </div>
  );
}
