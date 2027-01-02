// A page's cover on a card: a colour, or a picture from the vault as a small
// copy of it. A photo at its full size takes some fifty megabytes once it is
// unpacked, and a gallery shows twenty at a time.

import { useEffect, useState } from "react";

import { setCapped, touch } from "../../../lib/lru";
import { resolveLink } from "../../../lib/vault/assets";
import { fileUrl } from "../../../lib/vault/file-url";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { coverBackground, isPictureCover } from "../../pages/page/covers";
import { assetVersion } from "../../slides/events";
import { useWorkspace } from "../../workspace/store";

/** Wide enough for the largest card on a sharp screen. */
const SIZE = 1024;
/** Small copies kept, the ones used last; more than any window shows at once. */
const MAX = 240;

interface Copy {
  /** Its address once it is there; null for a picture that is shown as itself. */
  url?: string | null;
  coming: Promise<void>;
}

const copies = new WeakMap<VaultClient, Map<string, Copy>>();

function copyOf(client: VaultClient, path: string): Copy {
  const all = copies.get(client) ?? new Map<string, Copy>();
  copies.set(client, all);
  const key = `${path}@${assetVersion(path)}`;
  const known = touch(all, key);
  if (known) return known;
  const copy: Copy = {
    coming: client.assetThumb(path, SIZE).then(
      (bytes) => {
        copy.url = bytes ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/webp" })) : null;
      },
      () => {
        // Not a picture the vault keeps small copies of.
        copy.url = null;
      },
    ),
  };
  setCapped(all, key, copy, MAX, (old) => void old.coming.then(() => old.url && URL.revokeObjectURL(old.url)));
  return copy;
}

/** The cover as a CSS background, or null for none; a plain one until its picture is there. `wanted`: whether the card shows covers. */
export function useCover(note: Pick<NoteMeta, "path" | "cover">, wanted: boolean): string | null {
  const client = useWorkspace((s) => s.client);
  const cover = wanted && note.cover ? note.cover : null;
  const path = cover && isPictureCover(cover) ? resolveLink(note.path, cover) : null;
  const copy = client && path ? copyOf(client, path) : null;
  const [, arrived] = useState<Copy | null>(null);
  const waits = copy !== null && copy.url === undefined;
  useEffect(() => {
    // As it was drawn: the copy can have come since, and then nobody else draws the card again.
    if (!copy || !waits) return;
    let current = true;
    void copy.coming.then(() => current && arrived(copy));
    return () => {
      current = false;
    };
  }, [copy, waits]);
  if (!cover) return null;
  if (waits) return "var(--color-soft)";
  return coverBackground(cover, (src) => copy?.url ?? ((path && fileUrl(path)) || src));
}
