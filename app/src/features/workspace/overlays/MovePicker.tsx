import { useMemo, useState } from "react";

import { useShell } from "../../../lib/store";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt, projects } from "../tree";
import { ChooseList } from "./ChooseList";
import { goTo, placesFor } from "./move-places";

/** "Move to": Pages, any project or, for a page, another page to go inside,
 * filtered as you type, or a new project named by what is typed. A loose
 * page is "added to a project". */
export function MovePicker({ path }: { path: string }) {
  const notes = useWorkspace((s) => s.notes);
  const note = noteAt(notes, path);
  const [query, setQuery] = useState("");
  const close = () => useShell.getState().setMoving(null);
  const loose = Boolean(note && !note.project && !note.parent);
  // A new project only when it is chosen.
  const places = useMemo(() => placesFor(notes, note, query).map((place) => ({ ...place, makes: place.go.kind === "create" })), [notes, note, query]);
  const hint = note?.kind === "page" ? "a project or a page" : "a project";

  return (
    <ChooseList
      label="Move to"
      listLabel="Places"
      placeholder={loose ? `Add to ${hint}, or name a new project…` : `Move “${note ? titleOf(note) : path}” to ${hint}…`}
      query={query}
      onQuery={setQuery}
      rows={places}
      note={projects(notes).length === 0 && !query.trim() ? "No projects yet. Type a name to make one." : null}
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
