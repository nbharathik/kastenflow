// The slides' pictures between two starts: in the window's own database, beside the vault and never in it, each vault's apart. It holds
// copies only, so whatever goes wrong here means a picture is drawn again and nothing else.

import { openRecord } from "../../workspace/vault-window";
import { sumOf } from "./picture-key";

const NAME = "kasten-slide-pictures";
const PICTURES = "pictures";
const FACES = "faces";
/** Pictures kept over all vaults; those shown longest ago go first. */
const MOST = 3000;
/** Written since the last look at how many there are. */
const LOOK_EVERY = 100;
const DAY = 86_400_000;

/** What a deck's card showed last, to show it at once the next time. */
export interface Face {
  key: string;
  /** Which version of the file it was. */
  modified: number;
  size: number;
}

interface Kept {
  bytes: Blob;
  /** When it was last shown, to the day. */
  at: number;
}

let opening: Promise<IDBDatabase> | null = null;

export const canKeep = (): boolean => typeof indexedDB !== "undefined";

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const ask = indexedDB.open(NAME, 1);
    ask.onupgradeneeded = () => {
      ask.result.createObjectStore(PICTURES).createIndex("at", "at");
      ask.result.createObjectStore(FACES);
    };
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = () => reject(ask.error ?? new Error("The pictures could not be opened"));
  });
  return opening;
}

/** The open vault's part of the names; null with no vault to keep things for. */
export function vaultPart(): string | null {
  const vault = openRecord();
  return vault === null ? null : `${sumOf(vault)}/`;
}

async function turn(stores: string[], mode: IDBTransactionMode, work: (turn: IDBTransaction) => void): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const now = db.transaction(stores, mode);
    work(now);
    now.oncomplete = () => resolve();
    now.onerror = now.onabort = () => reject(now.error ?? new Error("The pictures could not be read"));
  });
}

/** The pictures kept under these names, those that are there. */
export async function readPictures(vault: string, keys: readonly string[]): Promise<Map<string, Blob>> {
  const found = new Map<string, Blob>();
  const old: [string, Blob][] = [];
  if (!canKeep() || keys.length === 0) return found;
  const today = Math.floor(Date.now() / DAY) * DAY;
  await turn([PICTURES], "readonly", (now) => {
    for (const key of keys) {
      const ask = now.objectStore(PICTURES).get(vault + key) as IDBRequest<Kept | undefined>;
      ask.onsuccess = () => {
        if (!ask.result) return;
        found.set(key, ask.result.bytes);
        if (ask.result.at < today) old.push([key, ask.result.bytes]);
      };
    }
  });
  if (old.length > 0) await turn([PICTURES], "readwrite", (now) => old.forEach(([key, bytes]) => now.objectStore(PICTURES).put({ bytes, at: today } satisfies Kept, vault + key)));
  return found;
}

let written = 0;

export async function writePicture(vault: string, key: string, bytes: Blob): Promise<void> {
  if (!canKeep()) return;
  await turn([PICTURES], "readwrite", (now) => void now.objectStore(PICTURES).put({ bytes, at: Math.floor(Date.now() / DAY) * DAY } satisfies Kept, vault + key));
  if (written++ % LOOK_EVERY === 0) await letGo();
}

/** Takes out the pictures shown longest ago, past the most there may be. */
async function letGo(): Promise<void> {
  await turn([PICTURES], "readwrite", (now) => {
    const store = now.objectStore(PICTURES);
    const count = store.count();
    count.onsuccess = () => {
      let over = count.result - MOST;
      if (over <= 0) return;
      const walk = store.index("at").openKeyCursor();
      walk.onsuccess = () => {
        const cursor = walk.result;
        if (!cursor || over-- <= 0) return;
        store.delete(cursor.primaryKey);
        cursor.continue();
      };
    };
  });
}

/** Every deck's last face in this vault, by path. */
export async function readFaces(vault: string): Promise<Map<string, Face>> {
  const faces = new Map<string, Face>();
  if (!canKeep()) return faces;
  await turn([FACES], "readonly", (now) => {
    const range = IDBKeyRange.bound(vault, `${vault}\uffff`);
    const names = now.objectStore(FACES).getAllKeys(range);
    const values = now.objectStore(FACES).getAll(range) as IDBRequest<Face[]>;
    values.onsuccess = () => values.result.forEach((face, i) => faces.set(String(names.result[i]).slice(vault.length), face));
  });
  return faces;
}

export async function writeFace(vault: string, path: string, face: Face | null): Promise<void> {
  if (!canKeep()) return;
  await turn([FACES], "readwrite", (now) => void (face ? now.objectStore(FACES).put(face, vault + path) : now.objectStore(FACES).delete(vault + path)));
}
