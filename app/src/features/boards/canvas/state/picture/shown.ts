// What a picture needs from the vault: the titles and first lines of notes,
// and the pictures on the board as data, so the file stands on its own.

import type { BoardNode, VaultClient } from "../../../../../lib/vault/types";
import { diagramPng, pngOfSvg } from "../../../../diagrams/picture";
import { titleOf } from "../../../../workspace/names";
import { useWorkspace } from "../../../../workspace/store";
import { noteAt } from "../../../../workspace/tree";
import { flowKind } from "../../model/flow";
import type { BoardController } from "../controller";
import type { Shown } from "./draw";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif" };

function dataUri(bytes: Uint8Array, type: string): string {
  let binary = "";
  // In pieces: a big picture would overflow the stack.
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/** The picture of a file. An SVG is drawn first: one inside another may name things that a picture must not fetch. */
async function imageOf(client: VaultClient, node: BoardNode): Promise<string> {
  const file = node.file ?? "";
  if (file.endsWith(".drawio")) return dataUri(await diagramPng(client, file, { scale: 2, maxSide: 2400 }), "image/png");
  const bytes = await client.readAsset(file);
  const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "svg") return dataUri(await pngOfSvg(new TextDecoder().decode(bytes), 2, 2400, "transparent"), "image/png");
  return dataUri(bytes, TYPES[ext] ?? "image/png");
}

const nameOf = (file: string) => file.slice(file.lastIndexOf("/") + 1);

/** What each thing shows, by its id, and how many pictures could not be read. */
export async function shownOn(board: BoardController, nodes: readonly BoardNode[]): Promise<{ shown: Map<string, Shown>; failed: number }> {
  const client = useWorkspace.getState().client;
  if (!client) throw new Error("no vault is open");
  const notes = board.deps.notes();
  const shown = new Map<string, Shown>();
  let failed = 0;
  await Promise.all(
    nodes.map(async (node) => {
      const kind = flowKind(node);
      const file = node.file ?? "";
      if (kind === "card") {
        const meta = noteAt(notes, file);
        shown.set(node.id, meta ? { title: titleOf(meta), excerpt: meta.excerpt } : { title: node.title ?? nameOf(file) });
      } else if (kind === "board" || kind === "file") {
        shown.set(node.id, { title: node.title ?? nameOf(file), excerpt: kind === "board" ? "Whiteboard" : file });
      } else if (kind === "image" || kind === "diagram") {
        const title = node.title ?? nameOf(file);
        try {
          shown.set(node.id, node.missing ? { title } : { title, image: await imageOf(client, node) });
        } catch {
          // The picture is drawn with its name in its place, and the notice says how many.
          failed++;
          shown.set(node.id, { title });
        }
      }
    }),
  );
  return { shown, failed };
}
