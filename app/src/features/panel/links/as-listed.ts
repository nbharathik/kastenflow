// How a page the core names by its title is shown in the panel's lists: as
// everywhere else, a day of the journal as that day and with its own icon.

import { iconOf, titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";

export function useAsListed(link: { path: string; title: string; icon: string | null }): { title: string; icon: string } {
  const title = useWorkspace((s) => {
    const note = noteAt(s.notes, link.path);
    return note ? titleOf(note) : link.title;
  });
  const icon = useWorkspace((s) => iconOf(noteAt(s.notes, link.path) ?? { icon: link.icon, kind: "page" }));
  return { title, icon };
}
