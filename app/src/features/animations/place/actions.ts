// What the list of animations does with one of them, each with its Undo.

import { editAnimation, EXTENSION, readAnimation } from "@kasten-slides/animation/file";

import { copyOrSay } from "../../../lib/said";
import { assetFilesChanged } from "../../slides/events";
import { useWorkspace } from "../../workspace/store";
import { inTrash, type Say } from "../../workspace/undo";
import { trashChanged } from "../../workspace/views/trash-changed";
import { copyTitle, type UsedPlace, usedWords } from "./facts";

const toast: Say = (text, how) => useWorkspace.getState().toast(text, how);
const failed = (say: Say, err: unknown) => say(err instanceof Error ? err.message : String(err), "failed");

/** Moves it to the trash. The places that show it are not changed, and are named. */
export async function trashAnimation(path: string, title: string, places: readonly UsedPlace[], say: Say = toast): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return false;
  let trashed: string;
  try {
    trashed = await client.trashAnimation(path);
  } catch (err) {
    failed(say, err);
    return false;
  }
  assetFilesChanged([path]);
  trashChanged();
  say(`Moved “${title}” to the trash${places.length > 0 ? `. It is still named in ${usedWords(places)}` : ""}`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().restore(trashed, say),
    fits: () => inTrash(trashed),
    again: (say) => trashAnimation(path, title, places, say),
    fitsAgain: () => client.animation(path).then(() => true, () => false),
  });
  return true;
}

/** Makes a copy under a name of its own. It is kept as a file and not written anew, so a program nobody has seen still waits for a click. */
export async function copyAnimation(path: string, title: string): Promise<string | null> {
  const { client } = useWorkspace.getState();
  if (!client) return null;
  try {
    const [doc, all] = await Promise.all([client.animation(path), client.animations()]);
    const name = copyTitle(title, all.map((one) => one.title));
    const text = editAnimation(doc.text, { settings: { title: name } });
    const made = (await client.addAsset(`${name}${EXTENSION}`, new TextEncoder().encode(text))).path;
    const { hash } = await client.animation(made);
    assetFilesChanged([made]);
    toast(`Made “${readAnimation(text).settings.title}”`, {
      label: "Undo",
      run: (say) => trashAnimation(made, name, [], say),
      fits: () => client.animation(made).then((now) => now.hash === hash, () => false),
    });
    return made;
  } catch (err) {
    failed(toast, err);
    return null;
  }
}

/** The Markdown that shows it, from the vault's own folder, so it is right in any page it is pasted in. */
export const linkTo = (path: string, title: string): string => `![${title.replace(/[[\]\\]/g, "\\$&")}](/${encodeURI(path).replace(/[()]/g, (sign) => (sign === "(" ? "%28" : "%29"))})`;

export async function copyLink(path: string, title: string): Promise<void> {
  if (await copyOrSay(linkTo(path, title), "the link")) toast("Copied the link. Paste it in a page to show the animation");
}
