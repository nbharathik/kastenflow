// Hands a finished export to the person. One file goes to Downloads as an exported deck does. Several go into a new folder there, one
// after the other and each in pieces, so a big project is not sent through memory at once; in a browser they are one `.zip`.

import { invoke } from "@tauri-apps/api/core";

import { inTauri } from "../../../lib/api";
import { lastPart } from "../../../lib/saved-file";
import type { VaultClient } from "../../../lib/vault/types";
import type { ExportJob, Written } from "../types";

const PIECE = 4 * 1024 * 1024;

/** Where it went (`saveDownload`'s answer) and what it is called. */
export interface Delivered {
  where: string;
  name: string;
}

export async function deliver(client: Pick<VaultClient, "saveDownload">, { name, files }: Written, { signal, progress }: ExportJob): Promise<Delivered> {
  const [only] = files;
  if (!only) throw new Error("There was nothing to save");
  signal?.throwIfAborted();
  if (files.length === 1) {
    const file = lastPart(only.name);
    return { where: await client.saveDownload(file, only.bytes, only.type), name: file };
  }
  if (!inTauri()) {
    const { zipStored } = await import("@kasten-slides/react/export-kit");
    const zip = zipStored(files.map((file) => ({ name: `${name}/${file.name}`, bytes: file.bytes })));
    return { where: await client.saveDownload(`${name}.zip`, zip, "application/zip"), name: `${name}.zip` };
  }
  const id = await invoke<string>("begin_download", { name });
  try {
    for (const [at, file] of files.entries()) {
      progress?.({ doing: "Saving the files", done: at, total: files.length });
      // An empty file is one piece too.
      for (let from = 0; from === 0 || from < file.bytes.length; from += PIECE) {
        signal?.throwIfAborted();
        // Header values are ASCII, hence the escaping.
        const headers = { "x-id": encodeURIComponent(id), "x-rel": encodeURIComponent(file.name), ...(from === 0 ? { "x-first": "1" } : {}) };
        await invoke("download_piece", file.bytes.slice(from, from + PIECE), { headers });
      }
    }
    signal?.throwIfAborted();
    return { where: await invoke<string>("finish_download", { id }), name };
  } catch (err) {
    // Why it stopped is what is said; a half-filled folder that stays is taken away by the next export.
    await invoke("cancel_download", { id }).catch(() => {});
    throw err;
  }
}
