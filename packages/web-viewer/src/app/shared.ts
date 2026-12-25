// What other apps shared. It waits on its own until the person adds it to the
// note box or discards it: any page can send something here, so nothing gets
// among a person's own words by itself.

import { sharedText } from "../capture/file";
import type { Store } from "../store/store";
import type { Prefs } from "./prefs";

export interface SharedThing {
  key: string;
  text: string;
}

interface Kept {
  /** Missing in what an earlier version kept. */
  key?: string;
  title?: string;
  text?: string;
  url?: string;
}

const TABLE = "shared";
const EARLIER = "last";
/** More than this do not wait at a time. */
const MOST = 50;

/** Keeps something shared until the page shows it. The service worker calls this. */
export async function keepShared(store: Store, { title = "", text = "", url = "" }: Kept): Promise<void> {
  const all = await store.all<Kept>(TABLE);
  if (all.length >= MOST) return;
  const newest = Math.max(0, ...all.map(({ key }) => parseInt(key ?? "0", 10)));
  // The moment comes first, so that they stay in their order.
  const key = `${Math.max(Date.now(), newest + 1)}-${crypto.randomUUID()}`;
  await store.write([{ table: TABLE, key, value: { key, title, text, url } satisfies Kept }]);
}

export class Shared {
  private things: readonly SharedThing[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly store: Store,
    private readonly prefs: Prefs,
  ) {}

  async start(): Promise<void> {
    const all = await this.store.all<Kept>(TABLE).catch(() => []);
    const things = all.map((kept) => ({ key: kept.key ?? EARLIER, text: sharedText(kept) }));
    this.show(things.filter(({ text }) => text).sort((a, b) => (parseInt(a.key, 10) || 0) - (parseInt(b.key, 10) || 0)));
    const empty = things.filter(({ text }) => !text);
    await this.store.write(empty.map(({ key }) => ({ table: TABLE, key, value: undefined }))).catch(() => undefined);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly get = (): readonly SharedThing[] => this.things;

  /** Into the note box, after anything already there. False when it could not be kept there; it then stays here. */
  async add({ key, text }: SharedThing): Promise<boolean> {
    // Another tab may have been quicker.
    if (await this.store.get(TABLE, key)) {
      const draft = this.prefs.getDraft();
      this.prefs.setDraft({ ...draft, text: draft.text.trim() ? `${draft.text.trimEnd()}\n\n${text}` : text });
      if (!(await this.prefs.flush())) {
        this.prefs.setDraft(draft);
        return false;
      }
      this.prefs.tell();
    }
    await this.discard({ key });
    return true;
  }

  async discard({ key }: Pick<SharedThing, "key">): Promise<void> {
    await this.store.write([{ table: TABLE, key, value: undefined }]);
    this.show(this.things.filter((thing) => thing.key !== key));
  }

  private show(things: readonly SharedThing[]): void {
    this.things = things;
    this.listeners.forEach((listener) => listener());
  }
}
