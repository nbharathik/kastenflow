// "Show on Home" and back, said in a notice with its Undo.

import { useWorkspace } from "../workspace/store";
import { homePins, MOST_PINS, showOnHome } from "./home-pins";

export function setOnHome(path: string, title: string, on: boolean): void {
  const { toast } = useWorkspace.getState();
  const at = homePins().indexOf(path);
  if (!showOnHome(path, on)) return toast(`Home shows ${MOST_PINS} pinned things at most. Take one off first`, "failed");
  toast(on ? `“${title}” is on Home` : `“${title}” is off Home`, {
    label: "Undo",
    run: () => showOnHome(path, !on, at < 0 ? undefined : at),
    again: () => showOnHome(path, on),
  });
}
