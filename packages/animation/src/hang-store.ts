// The programs that were running when a window last stopped answering, kept in the browser's own small store. It is the one store that
// can be written from beside a window that hangs.

const NAME = "kasten-animations";
const MOST = 50;

const open = (): Promise<IDBDatabase> =>
  new Promise((done, fail) => {
    const ask = indexedDB.open(NAME, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore("stopped");
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error ?? new Error("No store."));
  });

async function change(mode: IDBTransactionMode, work: (store: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((done, fail) => {
      const turn = db.transaction("stopped", mode);
      work(turn.objectStore("stopped"));
      turn.oncomplete = () => done();
      turn.onerror = () => fail(turn.error ?? new Error("Not kept."));
    });
  } finally {
    db.close();
  }
}

export const noteRunning = (marks: string[]): Promise<void> =>
  change("readwrite", (store) => {
    for (const mark of marks.slice(0, MOST)) store.put(Date.now(), mark);
  }).catch(() => {});

export const forgetRunning = (marks: string[]): Promise<void> =>
  change("readwrite", (store) => {
    for (const mark of marks) store.delete(mark);
  }).catch(() => {});

export async function wasNoted(mark: string): Promise<boolean> {
  let found = false;
  try {
    await change("readonly", (store) => {
      const ask = store.get(mark);
      ask.onsuccess = () => (found = ask.result !== undefined);
    });
  } catch {
    // Without a store nothing is remembered; the guard in the loops is still there.
  }
  return found;
}
