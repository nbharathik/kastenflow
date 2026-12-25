// An animation of the vault, opened to be shown: its file, the files its inputs name, and whether its program may start by itself. It
// is read again when one of those files changes, so what an agent or another window did is seen at once.

import { type AnimationFile, readAnimation } from "@kasten-slides/animation";
import { useCallback, useEffect, useState } from "react";

import type { AnimationDoc } from "../../lib/vault/animation-types";
import type { VaultClient } from "../../lib/vault/types";
import { ensureMathCommands } from "../maths/commands";
import { onAssetFiles } from "../slides/events";
import { useWorkspace } from "../workspace/store";

export interface OpenAnimation {
  doc: AnimationDoc;
  file: AnimationFile;
  /** The values of the inputs that are files of the vault, by the input's name. */
  inputs: Record<string, string>;
  known: boolean;
}

/** The largest file one input may be: it stands in a program's hands as text. */
const MOST_BYTES = 5_000_000;
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml" };

const dataUrl = (bytes: Uint8Array, type: string): Promise<string> =>
  new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(new Error("This picture could not be read."));
    reader.readAsDataURL(new Blob([bytes as BlobPart], { type }));
  });

/** The vault calls that read the files of inputs. */
export type InputReader = Pick<VaultClient, "readAsset" | "assetTable">;

/** What the program is given for each input that is a file: a table as its text, a picture as its bytes in an address. A file that
 * is gone is left out, and the program says which input it misses. */
export async function assetInputs(client: InputReader, file: AnimationFile): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { name, kind, value, asset } of file.settings.inputs ?? []) {
    if (value !== undefined || !asset) continue;
    if (kind !== "picture") {
      const text = await client.assetTable(asset).catch(() => null);
      if (text !== null) out[name] = text;
      continue;
    }
    const bytes = await client.readAsset(asset).catch(() => null);
    if (!bytes || bytes.length > MOST_BYTES) continue;
    const type = TYPES[asset.slice(asset.lastIndexOf(".") + 1).toLowerCase()];
    if (type) out[name] = await dataUrl(bytes, type);
  }
  return out;
}

export async function openAnimation(client: VaultClient, path: string): Promise<OpenAnimation> {
  const doc = await client.animation(path);
  const file = readAnimation(doc.text);
  const [inputs, known] = await Promise.all([assetInputs(client, file), client.animationKnown(doc.codeHash).catch(() => false), ensureMathCommands()]);
  return { doc, file, inputs, known };
}

/** The animation at `path`; `problem` says why there is none. */
export function useAnimation(path: string): { open: OpenAnimation | null; problem: string | null; allow: () => void } {
  const client = useWorkspace((s) => s.client);
  const [open, setOpen] = useState<OpenAnimation | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    let gone = false;
    let uses = new Set([path]);
    const load = () =>
      openAnimation(client, path).then(
        (next) => {
          if (gone) return;
          uses = new Set([path, ...(next.file.settings.inputs ?? []).flatMap((input) => input.asset ?? [])]);
          setOpen(next);
          setProblem(null);
        },
        (err: unknown) => {
          if (gone) return;
          setOpen(null);
          setProblem(err instanceof Error ? err.message : String(err));
        },
      );
    void load();
    const stop = onAssetFiles((paths) => paths.some((changed) => uses.has(changed)) && void load());
    return () => {
      gone = true;
      stop();
    };
  }, [client, path]);
  const allow = useCallback(() => {
    if (!open || open.known) return;
    setOpen({ ...open, known: true });
    // Not kept: it is asked again next time.
    client?.allowAnimation(open.doc.codeHash).catch(() => {});
  }, [client, open]);
  return { open, problem, allow };
}
