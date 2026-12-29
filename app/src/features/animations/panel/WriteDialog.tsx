// "Write it myself": a small program to begin with, what it draws beside it, and a name. Nothing is kept until it is saved.

import "../animations.css";

import type { AnimationSettings } from "@kasten-slides/animation";
import { useId, useMemo, useState } from "react";

import { said } from "../../../lib/said";
import { Button, IconButton } from "../../../ui/Button";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { Modal } from "../../../ui/Modal";
import { useWorkspace } from "../../workspace/store";
import { keepNew } from "../draw";
import type { InsertAnimation } from "../open";

import { ProgramEditor } from "./ProgramEditor";

const FIRST = `title("Every circle has a radius");
const c = circle({ r: 60, x: 480, y: 270 });
play(create(c));
step("Let it grow");
play(c.to({ r: 140, color: "accent2" }));
`;

export function WriteDialog({ insert, onClose }: { insert?: InsertAnimation; onClose: () => void }) {
  const client = useWorkspace((s) => s.client);
  const toast = useWorkspace((s) => s.toast);
  const heading = useId();
  const [code, setCode] = useState(FIRST);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const settings = useMemo<AnimationSettings>(() => ({ title: "Animation", start: "auto" }), []);

  const save = async () => {
    if (!client || busy) return;
    setBusy(true);
    try {
      const title = name.trim() || "Animation";
      const { path } = await keepNew(client, { ...settings, title }, code);
      insert?.(path, title);
      // In a page, the page's own Undo takes it out; a trashed file would leave a gap there.
      if (!insert) toast(`Kept “${title}”`, { label: "Undo", run: async () => client.trashAnimation(path) });
      onClose();
    } catch (err) {
      setBusy(false);
      said("Could not keep the animation")(err);
    }
  };
  const close = () => (code === FIRST ? onClose() : setLeaving(true));

  return (
    <Modal labelledBy={heading} onClose={close} className="kasten-animation-panel">
      <header className="kasten-animation-panel-head">
        <h2 id={heading}>Write an animation</h2>
        <input autoFocus className="ui-field w-56" aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button size="sm" tone="primary" disabled={busy} onClick={() => void save()}>
          {insert ? "Add to page" : "Save"}
        </Button>
        <IconButton icon="close" label="Close" onClick={close} />
      </header>
      <ProgramEditor settings={settings} initial={FIRST} editing onChange={setCode} onSave={() => void save()} />
      {leaving && (
        <ConfirmDialog title="Leave without saving?" confirm="Leave" danger onConfirm={onClose} onClose={() => setLeaving(false)}>
          The program is not saved yet.
        </ConfirmDialog>
      )}
    </Modal>
  );
}
