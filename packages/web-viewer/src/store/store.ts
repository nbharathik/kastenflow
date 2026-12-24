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
  /** Takes the whole store off the device. */
  destroy(): Promise<void>;
}

export class MemoryStore implements Store {
  private tables = new Map<string, Map<string, unknown>>();

  get<T>(table: string, key: string): Promise<T | undefined> {
    return Promise.resolve(this.tables.get(table)?.get(key) as T | undefined);
  }

  all<T>(table: string): Promise<T[]> {
    return Promise.resolve([...(this.tables.get(table)?.values() ?? [])] as T[]);
  }

  write(changes: readonly Change[]): Promise<void> {
    for (const { table, key, value } of changes) {
      let rows = this.tables.get(table);
      if (!rows) this.tables.set(table, (rows = new Map()));
      if (value === undefined) rows.delete(key);
      // A copy, as a database would keep one.
      else rows.set(key, structuredClone(value));
    }
    return Promise.resolve();
  }

  destroy(): Promise<void> {
    this.tables = new Map();
    return Promise.resolve();
  }
}
