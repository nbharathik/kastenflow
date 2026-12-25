// A quick note over where you are: the box of the small window, in the
// window itself. Enter keeps it and you are back where you were; Escape
// closes it, and the words are there again next time.

import "../../../capture/box.css";
import "./quick-note.css";

import { useMemo } from "react";

import { CaptureBox, type CaptureHost } from "../../../capture/CaptureBox";
import type { Target } from "../../../capture/targets";
import { useShell } from "../../../lib/store";
import { Modal } from "../../../ui/Modal";
import { keepRead } from "../keep-thought";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";

/** The page behind the box and its project: where a note made there most often belongs, after the Inbox. */
function placesHere(): Target[] {
  const { place, notes } = useWorkspace.getState();
  const page = place.view === "page" && place.path ? noteAt(notes, place.path) : undefined;
  if (!page || page.kind === "template") return [];
  const project = page.project ? notes.find((n) => n.kind === "project" && n.project === page.project) : undefined;
  return [...(page.kind === "project" ? [] : [{ kind: "page" as const, path: page.path, title: titleOf(page) }]), ...(project ? [{ kind: "project" as const, slug: project.project!, title: titleOf(project) }] : [])];
}

export function QuickNote() {
  const client = useWorkspace((s) => s.client);
  const close = () => useShell.getState().setQuickNote(false);
  const host = useMemo<CaptureHost | null>(
    () =>
      client && {
        client,
        hide: close,
        done: close,
        keep: (thought, target, open) => keepRead(thought, { target, open }),
        form: (path) => {
          close();
          void import("../../forms/open").then((m) => m.openForm(path));
        },
        notes: () => useWorkspace.getState().notes,
        here: placesHere(),
        // It is made anew each time it opens.
        onOpen: () => () => {},
      },
    [client],
  );
  if (!host) return null;
  return (
    <Modal label="Quick note" plain className="kasten-quick-note" onClose={close}>
      <CaptureBox host={host} />
    </Modal>
  );
}
