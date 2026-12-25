// The vault's pictures: fetched when a note that shows one is opened, kept on
// the device for the next time, the longest unseen making room for new ones.

import type { Store } from "../store/store";

interface Kept {
  sha: string;
  bytes: ArrayBuffer;
  seen: number;
}

/** Room for pictures on the device. */
const ROOM = 150_000_000;
/** A picture larger than this is shown, but not kept. */
const LARGEST = 20_000_000;

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon" };

export const typeOf = (path: string): string => TYPES[/\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ""] ?? "application/octet-stream";

/**
 * A drawing (SVG) can hold a script. In an `<img>` it never runs, but a person
 * can open a picture in a tab of its own, and there a `blob:` address belongs
 * to this page's origin. A `data:` address belongs to none.
 */
function addressOf(bytes: ArrayBuffer, type: string): string {
  if (type !== TYPES.svg) return URL.createObjectURL(new Blob([bytes], { type }));
  let text = "";
  for (let from = 0; from < bytes.byteLength; from += 0x8000) text += String.fromCharCode(...new Uint8Array(bytes, from, Math.min(0x8000, bytes.byteLength - from)));
  return `data:${type};base64,${btoa(text)}`;
}

export class Pictures {
  private readonly shown = new Map<string, Promise<string>>();
  private sizes: Map<string, { size: number; seen: number }> | null = null;

  constructor(
    private readonly store: Store,
    private readonly fetch: (sha: string) => Promise<ArrayBuffer>,
  ) {}

  /** An address for `<img>`, good until the page is closed. A failure is not remembered, so it can be tried again. */
  address(path: string, sha: string): Promise<string> {
    let address = this.shown.get(sha);
    if (!address) {
      address = this.load(sha).then((bytes) => addressOf(bytes, typeOf(path)));
      this.shown.set(sha, address);
      address.catch(() => this.shown.delete(sha));
    }
    return address;
  }

  private async load(sha: string): Promise<ArrayBuffer> {
    const kept = await this.store.get<Kept>("pictures", sha).catch(() => undefined);
    const bytes = kept?.bytes ?? (await this.fetch(sha));
    // Keeping it is a favour; a full disk must not keep it from being shown.
    if (bytes.byteLength <= LARGEST) void this.keep({ sha, bytes, seen: Date.now() }).catch(() => undefined);
    return bytes;
  }

  private async keep(picture: Kept): Promise<void> {
    if (!this.sizes) {
      this.sizes = new Map();
      for (const { sha, bytes, seen } of await this.store.all<Kept>("pictures")) this.sizes.set(sha, { size: bytes.byteLength, seen });
    }
    this.sizes.set(picture.sha, { size: picture.bytes.byteLength, seen: picture.seen });
    let total = [...this.sizes.values()].reduce((sum, { size }) => sum + size, 0);
    const gone: string[] = [];
    for (const [sha, { size }] of [...this.sizes].sort((a, b) => a[1].seen - b[1].seen)) {
      if (total <= ROOM) break;
      total -= size;
      gone.push(sha);
      this.sizes.delete(sha);
    }
    await this.store.write([{ table: "pictures", key: picture.sha, value: picture }, ...gone.map((sha) => ({ table: "pictures", key: sha, value: undefined }))]);
  }

  /** Signing out: no picture may be reached any more. */
  forget(): void {
    for (const address of this.shown.values()) address.then(URL.revokeObjectURL, () => undefined);
    this.shown.clear();
    this.sizes = null;
  }
}
