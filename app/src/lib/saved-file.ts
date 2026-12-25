// A file the person was handed: a notice says so, with Open and Show in folder. The desktop app opens and shows only what it has
// saved itself since it started (`downloads.rs`), so nothing else can be asked of it from here.

import { invoke } from "@tauri-apps/api/core";

import { useWorkspace } from "../features/workspace/store";
import { said } from "./said";

/** The last part of a path, whichever way its slashes lean. */
export const lastPart = (path: string): string => path.split(/[\\/]/).at(-1) || path;

/** Says that `name` was saved at `where`, as `saveDownload` answered. In a browser `where` is only the name, and the browser shows the file. */
export function saySaved(where: string, name: string, more: { details?: string; note?: string } = {}): void {
  const { toast } = useWorkspace.getState();
  const note = more.note ? `. ${more.note}` : "";
  if (where === name) return toast(`${name} downloaded${note}`, { details: more.details });
  toast(`Saved ${lastPart(where)}${note}`, {
    details: more.details,
    action: { label: "Open", run: () => invoke("open_download", { path: where }).catch(said(`Could not open ${lastPart(where)}`)) },
    also: { label: "Show in folder", run: () => invoke("show_download", { path: where }).catch(said("Could not open the folder")) },
  });
}
