// What stands before a smart page while smart pages are off: one sentence and
// one button. They are off until a person turns them on, for the vault or for
// a project that says its own; turning them on here is that person's click.

import { inTauri } from "../../../lib/api";
import { useWorkspace } from "../../workspace/store";
import { NEEDS_APP } from "../author/words";
import { projectChoice, setProjectSmart, smartAvailable } from "../availability";
import { setRunSwitch } from "../run-switch";
import type { GalleryGate } from "./sources";

export const TURN_ON = "Turn on smart pages";

/** What has to be turned on before a smart page can be made in `project` (none for the library); null when they are on there. */
export function smartGate(project?: string | null): GalleryGate | null {
  if (smartAvailable(project)) return null;
  const own = project && projectChoice(project) === "off" ? project : null;
  return {
    label: TURN_ON,
    text: own
      ? "Smart pages are off in this project. They are small apps that work with your notes, closed off from the web."
      : "Smart pages are off in this vault. They are small apps that work with your notes, closed off from the web.",
    async open() {
      const { toast } = useWorkspace.getState();
      if (!inTauri()) {
        toast(NEEDS_APP);
        return false;
      }
      const on = own ? await setProjectSmart(own, "on") : await setRunSwitch(true);
      if (!on) toast("Could not turn smart pages on. Try it in Settings, under Plugins.", "failed");
      return on;
    },
  };
}
