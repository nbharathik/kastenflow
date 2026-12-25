// The texts of versions, read once each, and how much each version changed,
// worked out one after the other when asked for: opening a history reads none.

import type { CommitInfo, VaultClient } from "../../lib/vault/types";
import type { Entry } from "./entries";
import { countOf, type Count } from "./entry-words";

/** Texts kept per vault: enough for the versions in view and those beside them. */
const MOST_TEXTS = 60;

interface Known {
  texts: Map<string, Promise<string | null>>;
  counts: Map<string, Count>;
}
const known = new WeakMap<VaultClient, Known>();

function knownOf(client: VaultClient): Known {
  let one = known.get(client);
  if (!one) known.set(client, (one = { texts: new Map(), counts: new Map() }));
  return one;
}

/** The time is part of it: the browser preview goes on writing in its newest version for a moment. */
const keyOf = (path: string, version: CommitInfo) => `${version.id} ${version.time} ${path}`;

/** The page's whole text at a version; null when it had none. */
export function versionText(client: VaultClient, path: string, version: CommitInfo): Promise<string | null> {
  const { texts } = knownOf(client);
  const key = keyOf(path, version);
  const read = texts.get(key) ?? client.version(version.id, path);
  // Used last, so forgotten last.
  texts.delete(key);
  texts.set(key, read);
  if (texts.size > MOST_TEXTS) texts.delete(texts.keys().next().value!);
  read.catch(() => texts.delete(key));
  return read;
}

const countKey = (path: string, { version, before }: Entry) => `${keyOf(path, version)} ${before?.id ?? ""}`;

/** How much an entry changed, if it was worked out already. */
export const knownCount = (client: VaultClient, path: string, entry: Entry): Count | undefined => knownOf(client).counts.get(countKey(path, entry));

interface Job {
  run(): Promise<void>;
}
const waiting: Job[] = [];
let working = false;

/** Lets the window draw and answer keys between two of them. */
const breath = () => new Promise<void>((go) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => go(), { timeout: 200 }) : setTimeout(go)));

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    for (;;) {
      await breath();
      const job = waiting.shift();
      if (!job) return;
      await job.run();
    }
  } finally {
    working = false;
  }
}

/** Works out how much an entry changed when its turn comes, and tells `heard`. Returns how to take the question back. */
export function askCount(client: VaultClient, path: string, entry: Entry, heard: (count: Count) => void): () => void {
  let live = true;
  const job: Job = {
    async run() {
      if (!live) return;
      try {
        const [after, before] = await Promise.all([versionText(client, path, entry.version), entry.before ? versionText(client, path, entry.before) : null]);
        const count = countOf(before, after);
        knownOf(client).counts.set(countKey(path, entry), count);
        if (live) heard(count);
      } catch {
        // A version that cannot be read has no count; looking at it says why.
      }
    },
  };
  waiting.push(job);
  void work();
  return () => {
    live = false;
    const at = waiting.indexOf(job);
    if (at >= 0) waiting.splice(at, 1);
  };
}
