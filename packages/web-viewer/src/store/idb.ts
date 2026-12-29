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
    return this.closed ? Promise.reject(new ClosedError()) : this.connect();
  }

  private connect(): Promise<IDBDatabase> {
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
          this.database = null;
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

  /** Its rows go first: they are then gone even while another page still holds the database. */
  async destroy(): Promise<void> {
    const open = this.connect();
    this.closed = true;
    await soon(this.empty(open)).catch(() => undefined);
    this.database = null;
    // Should it only open later, it is closed then.
    void open.then((database) => database.close(), () => undefined);
    await Promise.resolve();
    // The browser calls it blocked also when the other page is just about to let go, so only the time counts.
    await soon(done(indexedDB.deleteDatabase(this.name)));
  }

  private async empty(open: Promise<IDBDatabase>): Promise<void> {
    const transaction = (await open).transaction([...this.tables], "readwrite");
    for (const table of this.tables) transaction.objectStore(table).clear();
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("The browser's database refused"));
    });
  }
}

/** Another page, or work that does not end, holds the database. */
export class HeldError extends Error {
  constructor() {
    super("The browser's database is still in use");
    this.name = "HeldError";
  }
}

/** Longer than a page needs to let go of a database. */
const PATIENCE = 5000;

/** `work`, or an error when it takes too long. */
function soon<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new HeldError()), PATIENCE)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
