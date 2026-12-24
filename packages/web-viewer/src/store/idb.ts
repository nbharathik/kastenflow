// The store in the browser's own database (IndexedDB).

import { ClosedError, type Change, type Store } from "./store";

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The browser's database refused"));
  });

export class DiskStore implements Store {
  private database: Promise<IDBDatabase> | null = null;
  private closed = false;

  constructor(
    private readonly name: string,
    private readonly tables: readonly string[],
  ) {}

  private open(): Promise<IDBDatabase> {
    if (this.closed) return Promise.reject(new ClosedError());
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        for (const table of this.tables) if (!request.result.objectStoreNames.contains(table)) request.result.createObjectStore(table);
      };
      request.onerror = () => reject(request.error ?? new Error("The browser's database does not open"));
      request.onsuccess = () => {
        const database = request.result;
        // Only signing out, here or in another tab, ever asks for this: the database is about to be deleted.
        database.onversionchange = () => {
          this.closed = true;
          database.close();
        };
        database.onclose = () => (this.database = null);
        resolve(database);
      };
    }).catch((error: unknown) => {
      this.database = null;
      throw error;
    });
    return this.database;
  }

  async get<T>(table: string, key: string): Promise<T | undefined> {
    return (await done((await this.open()).transaction(table).objectStore(table).get(key))) as T | undefined;
  }

  async all<T>(table: string): Promise<T[]> {
    return (await done((await this.open()).transaction(table).objectStore(table).getAll())) as T[];
  }

  async write(changes: readonly Change[]): Promise<void> {
    if (changes.length === 0) return;
    const names = [...new Set(changes.map((change) => change.table))];
    const transaction = (await this.open()).transaction(names, "readwrite");
    const finished = new Promise<void>((resolve, reject) => {
      const fail = () => reject(transaction.error ?? new Error("The browser's database refused"));
      transaction.oncomplete = () => resolve();
      transaction.onabort = fail;
      transaction.onerror = fail;
    });
    for (const { table, key, value } of changes) {
      const rows = transaction.objectStore(table);
      if (value === undefined) rows.delete(key);
      else rows.put(value, key);
    }
    return finished;
  }

  async destroy(): Promise<void> {
    const open = this.database;
    this.closed = true;
    (await open?.catch(() => null))?.close();
    await done(indexedDB.deleteDatabase(this.name));
  }
}
