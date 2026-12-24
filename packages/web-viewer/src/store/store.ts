// Where the viewer keeps things on the device: a few tables of keys and
// values. One kind lies in the browser's database, one only in memory, for
// the sample notes and the tests.

export interface Change {
  table: string;
  key: string;
  /** Undefined takes the key away. */
  value: unknown;
}

export interface Store {
  get<T>(table: string, key: string): Promise<T | undefined>;
  all<T>(table: string): Promise<T[]>;
  /** All of them or none. */
  write(changes: readonly Change[]): Promise<void>;
  /**
   * Takes the whole store off the device, for good: from then on this store
   * refuses everything, so that an answer that comes in late cannot bring
   * anything back.
   */
  destroy(): Promise<void>;
}

export class ClosedError extends Error {
  constructor() {
    super("This device is signed out");
    this.name = "ClosedError";
  }
}

type Tables = Map<string, Map<string, unknown>>;

export class MemoryStore implements Store {
  private closed = false;

  /** `tables` is what outlives this store: another one on the same tables is the page after a reload. */
  constructor(private readonly tables: Tables = new Map()) {}

  private check(): Promise<void> {
    return this.closed ? Promise.reject(new ClosedError()) : Promise.resolve();
  }

  async get<T>(table: string, key: string): Promise<T | undefined> {
    await this.check();
    return this.tables.get(table)?.get(key) as T | undefined;
  }

  async all<T>(table: string): Promise<T[]> {
    await this.check();
    return [...(this.tables.get(table)?.values() ?? [])] as T[];
  }

  async write(changes: readonly Change[]): Promise<void> {
    await this.check();
    for (const { table, key, value } of changes) {
      let rows = this.tables.get(table);
      if (!rows) this.tables.set(table, (rows = new Map()));
      if (value === undefined) rows.delete(key);
      // A copy, as a database would keep one.
      else rows.set(key, structuredClone(value));
    }
  }

  destroy(): Promise<void> {
    this.closed = true;
    this.tables.clear();
    return Promise.resolve();
  }
}
