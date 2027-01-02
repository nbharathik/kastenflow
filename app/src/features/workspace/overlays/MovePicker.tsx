import { useMemo, useState } from "react";

import { useShell } from "../../../lib/store";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { holderOf, noteAt, projects } from "../tree";
import { ChooseList } from "./ChooseList";
import { goTo, placesFor } from "./move-places";

/** "Move to": the top of Pages, any project or, for a page or a project,
 * another page to go inside, filtered as you type, or a new page named by what
 * is typed. What is in no page yet is "put into" one. */
export function MovePicker({ path }: { path: string }) {
  const notes = useWorkspace((s) => s.notes);
  const note = noteAt(notes, path);
  const [query, setQuery] = useState("");
  const close = () => useShell.getState().setMoving(null);
  const loose = Boolean(note && !holderOf(notes, note));
  // A new page only when it is chosen.
  const places = useMemo(() => placesFor(notes, note, query).map((place) => ({ ...place, makes: place.go.kind === "create" })), [notes, note, query]);
  const hint = note?.kind === "page" || note?.kind === "project" ? "a page or project" : "a project";

  return (
    <ChooseList
      label="Move to"
      listLabel="Places"
      placeholder={loose ? `Put into ${hint}, or name a new page…` : `Move “${note ? titleOf(note) : path}” to ${hint}…`}
      query={query}
      onQuery={setQuery}
      rows={places}
      note={projects(notes).length === 0 && !query.trim() ? "No projects yet. Type the name of a page, or a new one." : null}
      onPick={(place) => {
        const { movingBy } = useShell.getState();
        close();
        if (movingBy) movingBy(place.go);
        else void goTo(path, place.go);
      }}
      onClose={close}
    />
  );
}
