// What a person does to skills. Each is an ordinary change to a page through
// the vault, so history has it, and each can be taken back.

import type { SkillChoice, SkillDraft } from "../../lib/vault/project-types";
import type { NoteFile, NoteMeta } from "../../lib/vault/types";
import { useShell } from "../../lib/store";
import { titleOf } from "../workspace/names";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { remember } from "../workspace/undo";
import { askWith } from "./for-chat";
import { isOn, isSkill, SKILL_TAG, skillsOf, WHEN } from "./model";

const workspace = () => useWorkspace.getState();
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const found = (path: string) => noteAt(workspace().notes, path);
const named = (paths: readonly string[]) => (paths.length === 1 ? `“${titleOf(found(paths[0]!)!)}”` : `${paths.length} skills`);

/** Writes one skill's switch; it moves at once and goes back when it could not be written. */
async function write(path: string, on: boolean): Promise<boolean> {
  const { client, noteChanged, toast } = workspace();
  const note = found(path);
  if (!client || !note) return false;
  const status = on ? "active" : "draft";
  noteChanged({ ...note, props: { ...note.props, Status: status } });
  try {
    noteChanged((await client.updateProps(path, { Status: status })).meta);
    return true;
  } catch (err) {
    const now = found(path);
    if (now) noteChanged({ ...now, props: note.props });
    toast(`Could not switch “${titleOf(note)}” ${on ? "on" : "off"}: ${message(err)}`, { failed: true, again: () => switchSkills([path], on) });
    return false;
  }
}

/** Switches skills on or off. The switch itself says what happened; Ctrl+Z takes it back. */
export async function switchSkills(paths: readonly string[], on: boolean): Promise<void> {
  const changing = paths.filter((path) => {
    const note = found(path);
    return note && isSkill(note) && isOn(note) !== on;
  });
  if (changing.length === 0) return;
  const words = `Switched ${named(changing)} ${on ? "on" : "off"}`;
  const done: string[] = [];
  for (const path of changing) if (await write(path, on)) done.push(path);
  if (done.length === 0) return;
  const all = async (to: boolean) => {
    let worked = true;
    for (const path of done) worked = (await write(path, to)) && worked;
    return worked;
  };
  const stand = (as: boolean) => done.every((path) => ((note) => note !== undefined && isOn(note) === as)(found(path)));
  remember(words, { run: () => all(!on), fits: () => stand(on), again: () => all(on), fitsAgain: () => stand(!on) });
}

/** Makes a skill; its page, or why it could not be made. `quiet` where what asked for it shows it: Ctrl+Z still takes it back. */
export async function makeSkill(draft: SkillDraft, quiet = false): Promise<{ note: NoteFile } | { problem: string }> {
  const { client } = workspace();
  if (!client) return { problem: "No vault is open" };
  const first = skillsOf(workspace().notes).length === 0;
  try {
    const note = await client.addSkill(draft);
    // The first one brings its project and its database along.
    if (first) await reloadLists();
    workspace().noteChanged(note.meta);
    const { path } = note.meta;
    const words = `Added “${titleOf(note.meta)}”`;
    const fits = () => found(path) !== undefined;
    if (quiet) remember(words, { run: (say) => workspace().trash(path, true, say), fits });
    else workspace().toast(words, { label: "Undo", run: (say) => workspace().trash(path, true, say), fits });
    return { note };
  } catch (err) {
    return { problem: message(err) };
  }
}

/** The properties that make a page a skill. */
const OWN = ["Kind", "For", "Status", WHEN];

/** Has a page used as a skill. What it was before is what undo gives back. */
export async function usePageAsSkill(note: NoteMeta, choice: SkillChoice = { kind: "skill", for: ["pages"] }): Promise<boolean> {
  const { client, noteChanged, toast } = workspace();
  if (!client) return false;
  try {
    const made = await client.useAsSkill(note.path, choice);
    noteChanged(made.meta);
    const { path } = made.meta;
    toast(`“${titleOf(made.meta)}” is a skill now: your AI follows it`, {
      label: "Undo",
      fits: () => ((now) => now !== undefined && isSkill(now))(found(path)),
      run: async () => {
        await client.updateProps(path, Object.fromEntries(OWN.map((key) => [key, note.props[key] ?? null])));
        noteChanged((await client.setTags(path, [], [SKILL_TAG])).meta);
        return true;
      },
      again: () => usePageAsSkill(note, choice),
    });
    return true;
  } catch (err) {
    toast(`Could not use “${titleOf(note)}” as a skill: ${message(err)}`, { failed: true, again: () => usePageAsSkill(note, choice) });
    return false;
  }
}

/** The page stays as it is and is no longer a skill. What it says about itself is kept, for when it is one again. */
export async function stopSkills(paths: readonly string[]): Promise<void> {
  const { client, noteChanged, toast } = workspace();
  if (!client) return;
  const words = paths.length === 1 ? `${named(paths)} is an ordinary page now` : `${named(paths)} are ordinary pages now`;
  const done: string[] = [];
  try {
    for (const path of paths) {
      noteChanged((await client.setTags(path, [], [SKILL_TAG])).meta);
      done.push(path);
    }
  } catch (err) {
    toast(`Could not stop using it as a skill: ${message(err)}`, { failed: true, again: () => stopSkills(paths.filter((p) => !done.includes(p))) });
  }
  if (done.length === 0) return;
  toast(done.length === paths.length ? words : `${done.length} of ${paths.length} are ordinary pages now`, {
    label: "Undo",
    fits: () => done.every((path) => found(path) !== undefined),
    run: async () => {
      for (const path of done) noteChanged((await client.setTags(path, [SKILL_TAG], [])).meta);
      return true;
    },
    again: () => stopSkills(done).then(() => true),
  });
}

/** Opens a new chat with the skill asked for, ready for what to use it on. One that is off is switched on first. */
export async function trySkill(path: string): Promise<void> {
  const note = found(path);
  if (!note) return;
  if (!isOn(note)) await switchSkills([path], true);
  const [{ useChat }, { prefillMessage }] = await Promise.all([import("../chat/store"), import("../chat/message-drafts")]);
  const chat = useChat.getState().start({ open: true, follow: false });
  prefillMessage(chat, askWith({ title: titleOf(note) }));
  useShell.getState().toggleChat(true);
}
