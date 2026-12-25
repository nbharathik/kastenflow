// The pictures on the web that a page shows a box for: fetched by the desktop
// app when the person asks, and kept in assets/ like a pasted one.

import { webPicture } from "../../../lib/api";
import { keepFile, relativeLink } from "../../../lib/vault/assets";
import type { VaultClient } from "../../../lib/vault/types";
import type { WebPictures } from "../../pages/editor/files";
import { useWorkspace } from "../store";

/** What the bytes are; the app has already refused what is no picture. */
export function pictureType(bytes: Uint8Array): string {
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  if (text.startsWith("\u0089PNG")) return "image/png";
  if (text.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
  if (text.startsWith("GIF8")) return "image/gif";
  if (text.startsWith("RIFF") && text.endsWith("WEBP")) return "image/webp";
  if (text.slice(4, 8) === "ftyp") return "image/avif";
  return "image/svg+xml";
}

const ENDING: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif", "image/svg+xml": "svg" };

/** What to call the picture at `address`: its own name there, else its site's, with the ending its bytes ask for. */
export function pictureName(address: string, type: string): string {
  let name = "";
  try {
    const { hostname, pathname } = new URL(address);
    name = `Picture from ${hostname.replace(/^www\./i, "")}`;
    name = decodeURIComponent(pathname).split("/").pop()!.replace(/\.[a-z]{3,4}$/i, "").trim().slice(0, 80) || name;
  } catch {
    // An escape that is not one: the site's name will do.
  }
  return `${name || "Picture from the web"}.${ENDING[type] ?? "png"}`;
}

/** For the page at `notePath()`, read each time: a rename moves it. */
export function pageWebPictures(client: Pick<VaultClient, "saveAsset" | "importSource">, notePath: () => string, now: () => Date): WebPictures {
  return {
    async fetch(address) {
      const bytes = await webPicture(address);
      const type = pictureType(bytes);
      return new File([bytes as BlobPart], pictureName(address, type), { type });
    },
    keep: (picture) => keepFile(client, picture, now()),
    link: (path) => relativeLink(notePath(), path),
    tell: (text, failed) => useWorkspace.getState().toast(text, failed ? "failed" : undefined),
    offer(text, label, run) {
      const { toast } = useWorkspace.getState();
      toast(text, { label, run });
      const id = useWorkspace.getState().toasts.at(-1)?.id;
      return () => void (id !== undefined && useWorkspace.getState().dismiss(id));
    },
  };
}
