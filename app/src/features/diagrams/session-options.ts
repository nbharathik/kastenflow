// How a diagram's open editor stands, and what its session (session.ts) is
// given to work with.

import type { DiagramStore } from "./left-unsaved";
import type { EditorAction } from "./protocol";

/** How a diagram's open editor stands, for the line beside it. */
export type EditorStatus =
  | { kind: "loading" }
  /** The editor has not been heard of for a while, and should have been. `started`: it began, but never showed the diagram. */
  | { kind: "silent"; started: boolean }
  | { kind: "ready" }
  | { kind: "unsaved" }
  | { kind: "saving" }
  | { kind: "saved" }
  /** The file changed elsewhere while it was open, or is gone: what is drawn now goes to this copy, and the copy is what is being edited. */
  | { kind: "copy"; path: string }
  | { kind: "error"; message: string }
  /** The source is saved, and the picture of it was refused. */
  | { kind: "no-picture"; message: string };

export interface SessionOptions {
  path: string;
  /** The source as it was read, and the hash a save brings back. */
  xml: string;
  hash: string;
  dark: boolean;
  /** Its picture is missing or older than the source: it is drawn as soon as the editor has the diagram. */
  undrawn?: boolean;
  /** That picture was kept. */
  onDrawn?(): void;
  client: DiagramStore;
  /** Sends a message to the editor. */
  post(action: EditorAction): void;
  onStatus?(status: EditorStatus): void;
  /** The file the session writes is another now (after a conflict). */
  onMoved?(path: string): void;
  /** A link in the diagram was clicked. */
  onLink?(href: string): void;
  /** `render`: the diagram is only drawn again for its picture, which is saved and the session is done. `png`: it is only drawn once as a
   * PNG (`scale` times its size) for `onPng`, and nothing is saved. */
  mode?: "edit" | "render" | "png";
  /** Render mode: whether the picture was kept. A PNG: whether it was drawn. */
  onDone?(ok: boolean): void;
  /** Png mode: the PNG, or null when the editor did not draw one. */
  onPng?(bytes: Uint8Array | null): void;
  /** Png mode: how many times its size the PNG is drawn (2). */
  scale?: number;
  /** How long after the last change the source is saved (800 ms). */
  saveAfterMs?: number;
  /** How long after the last change the picture is drawn and saved (2 s). */
  pictureAfterMs?: number;
  /** How long an export is waited for (10 s; closing waits 1.5 s). */
  exportWaitMs?: number;
  /** How long the editor is waited for before it is said to be silent (20 s). */
  silentAfterMs?: number;
}
