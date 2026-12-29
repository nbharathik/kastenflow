// The files a talk needs: a handout, a PDF, and the file somebody asked for under a name of theirs. Each is made as the editor's own Export
// makes it and goes to the Downloads folder, where no file is ever written over.

import type { VaultClient } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import { markOf, openDeck } from "./open-deck";
import { type Saved, saveTalk } from "./save";

export type TalkFile = "handout" | "pdf" | "pptx";

export interface Made {
  /** Where it was saved. */
  where: string;
  /** How many things could not be written exactly. */
  inexact: number;
  mark: string;
}

/** Makes one file of the deck and saves it, under `name` when one is asked for. */
export async function makeTalkFile(client: VaultClient, path: string, what: TalkFile, name?: string): Promise<Made> {
  await flushPath(path);
  const session = await openDeck(client, path);
  try {
    const { signal } = new AbortController();
    const mark = await markOf(session.deck);
    const made = await (what === "pptx" ? session.exports.pptx({}, { signal }) : session.exports.pdf({ steps: "final", notes: what === "handout" }, { signal }));
    const { file } = made;
    return { where: await client.saveDownload(name ?? file.name, file.bytes, file.type), inexact: made.warnings.length, mark };
  } finally {
    await session.dispose();
  }
}

/** The kind of file a name asks for. */
export const kindOf = (file: string): "pdf" | "pptx" => (/\.pptx$/i.test(file) ? "pptx" : "pdf");

/** A name as it is typed, made one a file can have: an ending is added when there is none, and what no system allows is left out. */
export function fileName(typed: string): string {
  const name = typed
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return name === "" || /\.(?:pdf|pptx)$/i.test(name) ? name : `${name}.pdf`;
}

/** Makes the file that was asked for and notes in the deck when that was, and of which state of it. */
export async function handIn(client: VaultClient, path: string, file: string): Promise<{ made: Made; saved: Saved }> {
  const made = await makeTalkFile(client, path, kindOf(file), file);
  const saved = await saveTalk(client, path, `deck: hand in ${file}`, (now) =>
    now?.handIn ? { ...now, handIn: { ...now.handIn, at: new Date().toISOString(), mark: made.mark } } : now,
  );
  return { made, saved };
}
