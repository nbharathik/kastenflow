import "./diagrams.css";

import { useEffect, useRef } from "react";

import type { DiagramPreview } from "../../lib/vault/types";
import { openUrl } from "../../lib/api";
import { useKept } from "../../lib/use-kept";
import { registerWriter } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { editorPage, originOf, useDiagramEditor } from "./editor";
import { useDiagramHost } from "./host-store";
import { titleOfPath } from "./names";
import { encode, frameUrl, fromFrame, outsideLink, pageLink, parseEvent, type EditorUi } from "./protocol";
import { DrawioSession, type EditorStatus } from "./session";
import { diagramChanged } from "./store";
import { useAppDark } from "./useAppDark";

/** The sandbox of the editor's frame: its own scripts, its own origin, and what an editor needs of a window. No top navigation, and no way to Kasten's commands. */
export const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads";

export interface FrameProps {
  /** The diagram as it was read: its file, source and the hash a save brings back. */
  file: { path: string; xml: string; hash: string; preview?: DiagramPreview };
  /** `render`: drawn again off screen for its picture, then done. `png`: drawn once off screen as a PNG for `onPng`. */
  mode?: "edit" | "render" | "png";
  /** Png mode: how many times its size (2). */
  scale?: number;
  onPng?(bytes: Uint8Array | null): void;
  ui?: EditorUi;
  /** Kept off screen, out of the tab order and away from screen readers. */
  hidden?: boolean;
  title: string;
  onSession?(session: DrawioSession | null): void;
  onStatus?(status: EditorStatus): void;
  onMoved?(path: string): void;
  onDone?(ok: boolean): void;
}

/** What goes on as long as the frame does: the session, how to stop hearing the frame, and how to stop being asked to write. */
interface Conversation {
  session: DrawioSession;
  deafen(): void;
  forget(): void;
}

/** A link in a diagram: a web or mail address opens in the system's browser, a `[[Page]]` opens that page; anything else does nothing. */
export function followLink(href: string): void {
  const outside = outsideLink(href);
  if (outside) return void openUrl(outside);
  const page = pageLink(href);
  if (page) void useWorkspace.getState().openTitle(page);
}

/** The diagram editor in its frame, talking the embed protocol through a session that keeps the diagram saved. The editor must be installed (`editorPage`). */
export function DrawioFrame({ file, mode = "edit", scale, ui, hidden, title, onSession, onStatus, onMoved, onDone, onPng }: FrameProps) {
  const client = useWorkspace((s) => s.client);
  const installed = useDiagramEditor((s) => s.info?.installed ?? false);
  const dark = useAppDark();
  const frame = useRef<HTMLIFrameElement>(null);
  // The frame takes the theme it opens in; a change of theme shows when it is next opened.
  const theme = useRef(dark);
  const page = installed ? editorPage() : null;
  const callbacks = useRef({ onSession, onStatus, onMoved, onDone, onPng });
  callbacks.current = { onSession, onStatus, onMoved, onDone, onPng };
  // What the conversation begins with, read when it starts.
  const start = useRef(file);
  start.current = file;

  // The conversation lasts as long as the frame does, and the frame stays as it is while the tab is hidden: its editor does not begin again,
  // so a new session would never hear that it is ready, and would save over a file that has changed since it read it. Closing the tab ends both.
  // Only a different file (or the editor arriving) starts another conversation; saving the same one does not.
  const talk = useKept<Conversation | null>(
    () => {
      // The frame itself: React empties the ref while the tab is hidden, when the editor is still heard.
      const element = frame.current;
      if (!page || !client || !element) return null;
      const origin = originOf(page);
      // A custom scheme's origin may read as "null": the frame's own window is the check there.
      const target = /^https?:/.test(origin) ? origin : "*";
      const opened = start.current;
      const session = new DrawioSession({
        path: opened.path,
        xml: opened.xml,
        hash: opened.hash,
        dark: theme.current,
        undrawn: opened.preview !== undefined && opened.preview !== "fresh",
        onDrawn: () => diagramChanged(session.path),
        client,
        mode,
        ...(scale === undefined ? {} : { scale }),
        post: (action) => element.contentWindow?.postMessage(encode(action), target),
        onStatus: (status) => callbacks.current.onStatus?.(status),
        onMoved: (path) => callbacks.current.onMoved?.(path),
        onLink: followLink,
        onDone: (ok) => callbacks.current.onDone?.(ok),
        onPng: (bytes) => callbacks.current.onPng?.(bytes),
      });
      callbacks.current.onSession?.(session);
      const onMessage = (event: MessageEvent) => {
        if (!fromFrame(event, element.contentWindow, origin)) return;
        session.handle(parseEvent(event.data));
      };
      window.addEventListener("message", onMessage);
      const writer = { file: () => ({ path: session.path, title: titleOfPath(session.path) }), flush: () => session.flush(), unsaved: () => session.unsaved };
      const forget = mode === "edit" ? registerWriter(writer) : () => {};
      return { session, deafen: () => window.removeEventListener("message", onMessage), forget };
    },
    (last) => {
      if (!last) return;
      last.deafen();
      callbacks.current.onSession?.(null);
      // What is waiting is written; there is no frame left to draw the picture.
      last.session.closing();
      // It is waited for until then: what could not be written goes on as a change that was left (left-unsaved.ts).
      void last.session.flush().finally(() => {
        last.session.dispose();
        last.forget();
      });
    },
    [page, client, mode, file.path],
  );
  const session = talk?.session ?? null;

  // While an editor has it open, its pictures are the editor's to keep: nothing draws them again meanwhile. Out of sight it draws none.
  useEffect(() => {
    if (!session || mode !== "edit") return;
    const { path } = session;
    useDiagramHost.getState().setEditing(path, true);
    session.shown();
    return () => {
      useDiagramHost.getState().setEditing(path, false);
      void session.hidden();
    };
  }, [session, mode]);

  if (!page) return null;
  return (
    <iframe
      ref={frame}
      src={frameUrl(page, { dark: theme.current, ui, lang: "en" })}
      title={title}
      sandbox={FRAME_SANDBOX}
      referrerPolicy="no-referrer"
      className={hidden ? "kasten-diagram-hidden" : "kasten-diagram-frame"}
      {...(hidden ? { "aria-hidden": true, tabIndex: -1 } : {})}
    />
  );
}
