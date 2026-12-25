// Asking for "Change layout": from a project's menus and the palette. The
// dialog's code loads when it is asked for, and it stands in the window by
// itself, so nothing of it is in the window's start.

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { currentProject } from "../overview/open";

let open = false;

export async function openLayoutPicker(project: NoteMeta): Promise<void> {
  if (open) return;
  open = true;
  try {
    const [{ createRoot }, { createElement }, { LayoutPicker }] = await Promise.all([import("react-dom/client"), import("react"), import("./LayoutPicker")]);
    const root = createRoot(document.createElement("div"));
    root.render(
      createElement(LayoutPicker, {
        project,
        onClose: () => {
          open = false;
          root.unmount();
        },
      }),
    );
  } catch (err) {
    open = false;
    useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
  }
}

/** The palette's "Change project layout": the project of where the person is. */
export function changeCurrentLayout(): void {
  const { place, notes, toast } = useWorkspace.getState();
  const project = currentProject(place, notes);
  if (!project) return toast("Open a page of a project first.");
  void openLayoutPicker(project);
}
