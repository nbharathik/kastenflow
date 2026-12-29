// The Quick add section: something new, straight into the project. A page, a
// whiteboard, a deck and a diagram open as they are made; a task and a quick
// note are written here, one after the other, without leaving the page.

import { useRef, useState } from "react";

import { FoldBox } from "../../../lib/FoldBox";
import { said } from "../../../lib/said";
import { Button } from "../../../ui/Button";
import type { IconName } from "../../../ui/icons";
import { startNewBoard } from "../../boards/store";
import { DashCard } from "../../dashboard/DashCard";
import { startNewDeck } from "../../slides/store";
import { addNote } from "../../tags/actions";
import { Capture } from "../../workspace/views/Capture";
import { newPage } from "../home-actions";

type Writing = "task" | "note";

export function QuickAdd({ folder }: { folder: string }) {
  const [writing, setWriting] = useState<Writing | null>(null);
  const write = (what: Writing) => () => setWriting((now) => (now === what ? null : what));
  const things: { label: string; icon: IconName; run(): void; writes?: Writing }[] = [
    { label: "Page", icon: "page-plus", run: () => newPage(folder) },
    { label: "Task", icon: "todo", run: write("task"), writes: "task" },
    { label: "Quick note", icon: "zap", run: write("note"), writes: "note" },
    { label: "Whiteboard", icon: "board", run: () => startNewBoard(folder) },
    { label: "Deck", icon: "present", run: () => startNewDeck(folder) },
    // The diagram editor's actions load when one is asked for.
    { label: "Diagram", icon: "diagram", run: () => void import("../../diagrams/actions").then((m) => m.newDiagram({ project: folder })).catch(said("Could not make a diagram")) },
  ];
  return (
    <DashCard title="Quick add" icon="plus">
      <FoldBox open={writing !== null} stage={writing}>
        <div className="kasten-projpanel-add">
          {things.map(({ label, icon, run, writes }) => (
            <Button key={label} size="sm" tone="quiet" icon={icon} aria-label={`New ${label.toLowerCase()} in this project`} aria-expanded={writes && writing === writes} onClick={run}>
              {label}
            </Button>
          ))}
        </div>
        {writing === "task" && <TaskField folder={folder} onClose={() => setWriting(null)} />}
        {writing === "note" && <Capture project={folder} autoFocus label="Quick note for this project" className="mt-1.5" />}
      </FoldBox>
    </DashCard>
  );
}

function TaskField({ folder, onClose }: { folder: string; onClose(): void }) {
  const [text, setText] = useState("");
  const busy = useRef(false);
  const add = async () => {
    const title = text.trim();
    if (!title || busy.current) return;
    busy.current = true;
    const made = await addNote("task", title, {}, { project: folder });
    busy.current = false;
    // What was typed while it was made is the next one.
    if (made) setText((now) => (now.trim() === title ? "" : now));
  };
  return (
    <input
      autoFocus
      className="ui-field kasten-projpanel-task"
      aria-label="New task in this project"
      placeholder="Type a task, then Enter"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") void add();
        else if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    />
  );
}
