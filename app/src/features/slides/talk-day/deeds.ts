// What the buttons and menus of a talk do, each with its notice. The parts that bring the slide engine are loaded when one is pressed.

import type { DeckInfo } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import type { TalkFile } from "./files";
import { givenName } from "./words";
import type { Talk } from "./facts";

type Named = Pick<DeckInfo, "path" | "title">;

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const say = (text: string, how?: "failed") => useWorkspace.getState().toast(text, how);

/** Files being made: pressed twice, the first one is on its way. */
const making = new Set<string>();

async function once(key: string, starts: string, work: () => Promise<string>, failed: string): Promise<void> {
  if (making.has(key)) return;
  making.add(key);
  say(starts);
  try {
    say(await work());
  } catch (error) {
    say(`${failed}: ${words(error)}`, "failed");
  } finally {
    making.delete(key);
  }
}

const inexactly = (n: number) => (n === 0 ? "" : `. ${n === 1 ? "One thing" : `${n.toLocaleString()} things`} could not be written exactly`);

/** Saves the slides as a PDF, or as a handout: each slide with its notes under it. */
export function saveTalkFile({ path, title }: Named, what: Exclude<TalkFile, "pptx">): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return Promise.resolve();
  const name = what === "pdf" ? "PDF" : "handout";
  return once(
    `${what}:${path}`,
    `Making the ${name}…`,
    async () => {
      const { makeTalkFile } = await import("./files");
      const made = await makeTalkFile(client, path, what);
      return `Saved the ${name} of “${title}”: ${made.where}${inexactly(made.inexact)}`;
    },
    `The ${name} was not made`,
  );
}

/** Makes the file that was asked for, under its name, and notes the day in the deck. */
export function handInFile({ path }: Named, file: string): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return Promise.resolve();
  return once(
    `hand-in:${path}`,
    `Making ${file}…`,
    async () => {
      const { handIn } = await import("./files");
      const { made } = await handIn(client, path, file);
      return `Ready to hand in: ${made.where}${inexactly(made.inexact)}`;
    },
    `${file} was not made`,
  );
}

export async function takeDayAway({ path, title }: Named): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  const { saveTalk, toldTalk } = await import("./save");
  await toldTalk(`“${title}” has no day any more`, () => saveTalk(client, path, "deck: take the day of the talk away", () => null));
}

/** Names the deck as it stands now, in its own history. The browser preview keeps no names. */
export async function nameGiven({ info, talk }: Talk): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  await flushPath(info.path);
  await client.nameVersion(info.path, givenName(talk));
}
