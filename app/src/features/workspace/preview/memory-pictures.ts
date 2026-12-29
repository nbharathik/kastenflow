// The pictures of the browser preview's vault: the client's part for the gallery
// (commands/assets.rs), on the pictures kept in memory (memory-assets.ts).

import type { AddedAsset, AssetEdit, AssetInfo, AssetUsage, NewAsset, TableFile, TrashedAssets } from "../../../lib/vault/asset-types";
import type { Trashed } from "../../../lib/vault/types";
import { MemoryAssets, documentsOf, isAssetPath, isTable } from "./memory-assets";
import { MemoryKits } from "./memory-kits";

export class MemoryPictures extends MemoryKits {
  /** Kept in memory for this session only: files are too big for the
   * preview's local storage. */
  protected pictures = new MemoryAssets();

  protected override keeps(file: string): boolean {
    return this.pictures.has(file) || super.keeps(file);
  }

  async saveAsset(name: string, bytes: Uint8Array): Promise<string> {
    return (await this.addAsset(name, bytes)).path;
  }

  async addAsset(name: string, bytes: Uint8Array, meta: NewAsset = {}): Promise<AddedAsset> {
    return this.pictures.add(name, bytes, meta, "person", this.now());
  }

  async readAsset(path: string): Promise<Uint8Array> {
    const bytes = this.pictures.bytesOf(path);
    if (!bytes) throw new Error(`There is no picture at ${path}`);
    return bytes;
  }

  async assetTables(): Promise<TableFile[]> {
    return this.pictures.tables();
  }

  async assetTable(path: string): Promise<string> {
    const bytes = isTable(path) ? this.pictures.bytesOf(path) : undefined;
    if (!bytes) throw new Error(`There is no table at ${path}`);
    return new TextDecoder().decode(bytes);
  }

  async assets(): Promise<AssetInfo[]> {
    return this.pictures.list();
  }

  async asset(path: string): Promise<AssetInfo> {
    return this.pictures.get(path);
  }

  async setAssetMeta(path: string, edit: AssetEdit): Promise<AssetInfo> {
    return this.pictures.setMeta(path, edit);
  }

  /** The preview makes no thumbnails: the original is shown. */
  async assetThumb(_path: string, _size: 256 | 1024): Promise<Uint8Array | undefined> {
    return undefined;
  }

  async assetsUsage(): Promise<Record<string, AssetUsage>> {
    const { notes, boards, decks } = documentsOf(this.data, await this.list());
    return this.pictures.usage(notes, boards, decks);
  }

  async assetUsage(path: string): Promise<AssetUsage> {
    if (!isAssetPath(path)) throw new Error(`Not a path in assets/: ${path}`);
    return (await this.assetsUsage())[path] ?? { notes: [], boards: [], decks: [] };
  }

  /** The pictures in the trash, by where they lie there; for this session, as the others are. */
  private trashedPictures = new Map<string, ReturnType<MemoryAssets["take"]>>();

  async trashAssets(paths: string[]): Promise<TrashedAssets> {
    const usage = await this.assetsUsage();
    const title = (path: string) => [...(usage[path]?.notes ?? []), ...(usage[path]?.boards ?? []), ...(usage[path]?.decks ?? [])][0]?.title;
    const kept = paths.flatMap((path) => (title(path) === undefined ? [] : [{ path, usedIn: title(path)! }]));
    const going = paths.filter((path) => title(path) === undefined);
    if (going.length === 0 && kept[0]) throw new Error(`${kept[0].path} is still used in “${kept[0].usedIn}”, so it stays`);
    const when = this.freeStamp();
    const trashed = going.map((path) => {
      const to = `.trash/${when}/${path}`;
      this.trashedPictures.set(to, this.pictures.take(path));
      this.data.trash[to] = { text: "", when, original: path };
      return to;
    });
    this.persist();
    return { trashed, kept };
  }

  async restoreAssets(trashed: string[]): Promise<string[]> {
    const back = trashed.map((from) => {
      const held = this.trashedPictures.get(from);
      const item = this.data.trash[from];
      if (!held || !item) throw new Error(`${from} is not in the trash`);
      if (this.pictures.has(item.original)) throw new Error(`There is another file at ${item.original} now`);
      return { from, to: item.original, held };
    });
    for (const { from, to, held } of back) {
      this.pictures.put(to, held);
      this.trashedPictures.delete(from);
      delete this.data.trash[from];
    }
    this.persist();
    return back.map(({ to }) => to);
  }

  override async listTrash(): Promise<Trashed[]> {
    return (await super.listTrash()).map((item) => (isAssetPath(item.original) ? { ...item, title: item.original.split("/").pop()! } : item));
  }
}
