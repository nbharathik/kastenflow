// Publishing in the browser preview: the same screens over the sample vault,
// with a pretend site kept in memory. Nothing is sent anywhere.

import type { NoteMeta } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { vaultLanguage } from "../workspace/language/vault-language";
import { useWorkspace } from "../workspace/store";
import type { PublishApi } from "./api";
import { readLayout } from "../workspace/page/page-layout";
import type { LeftOut, PublishAsk, PublishedItem, PublishedNow, PublishedSite, PublishSource, SourcePage } from "./types";

let site: PublishedSite | null = null;
let items: PublishedItem[] = [];

const slugOf = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "page";

const markOf = (text: string) => {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(16);
};

const client = () => {
  const open = useWorkspace.getState().client;
  if (!open) throw new Error("No vault is open");
  return open;
};

/** The notes that go with the asked one, itself first. */
function chosen(ask: PublishAsk, notes: readonly NoteMeta[]): NoteMeta[] {
  const top = notes.find((n) => n.path === ask.path);
  if (!top) throw new Error("That page is not in the vault any more");
  if (ask.kind !== "project" && !ask.subpages) return [top];
  if (top.kind === "project") return [top, ...notes.filter((n) => n.project === top.project && n.path !== top.path)];
  const out = [top];
  for (const note of out) if (note.id) out.push(...notes.filter((n) => n.parent === note.id && !out.includes(n)));
  return out;
}

/** Where the page of an item is now: found by its name for the vault, as the app does. */
async function whereNow(item: PublishedItem): Promise<PublishedItem> {
  const id = item.pages[0]?.id;
  const note = id ? (await client().list()).find((n) => n.id === id) : undefined;
  return note ? { ...item, path: note.path } : item;
}

async function source(ask: PublishAsk): Promise<PublishSource> {
  const was = (await Promise.all(items.map(whereNow))).find((i) => i.path === ask.path);
  if (ask.kind === "deck") {
    const deck = (await client().decks()).find((d) => d.path === ask.path);
    if (!deck) throw new Error("That deck is not in the vault any more");
    const text = (await client().deck(ask.path)).text;
    const mark = markOf(text);
    const language = (JSON.parse(text) as { present?: { language?: string } }).present?.language ?? null;
    const slug = was?.slug ?? slugOf(deck.title);
    return { kind: "deck", path: ask.path, title: deck.title, slug, pages: [{ path: ask.path, id: null, title: deck.title, icon: null, cover: null, language, parent: null, slug: "", body: "", mark }], leftOut: [] };
  }
  const leftOut: LeftOut[] = [];
  const pages: SourcePage[] = [];
  const taken = new Set<string>();
  const usual = await vaultLanguage(client());
  const notes = chosen(ask, await client().list());
  if (notes[0]!.locked) throw new Error("This page is locked, so it is never published. Unlock it first");
  for (const [i, note] of notes.entries()) {
    const why = note.locked ? "locked" : ask.skip.includes(note.path) ? "skipped" : i > 0 && note.kind === "journal" ? "journal" : null;
    if (why) {
      leftOut.push({ path: note.path, title: note.title, why });
      continue;
    }
    const { prefix, body } = splitFrontmatter((await client().read(note.path)).text);
    const language = readLayout(prefix).language ?? usual;
    let slug = i === 0 ? "" : slugOf(note.title);
    for (let n = 2; i > 0 && taken.has(slug); n++) slug = `${slugOf(note.title)}-${n}`;
    taken.add(slug);
    pages.push({
      path: note.path,
      id: note.id,
      title: note.title,
      icon: note.icon,
      cover: note.cover,
      language,
      parent: notes.find((n) => n.id !== null && n.id === note.parent)?.path ?? null,
      slug,
      body,
      mark: markOf([note.title, note.icon, note.cover, body, ...(language ? [language] : [])].join("\n")),
    });
  }
  return { kind: ask.kind, path: ask.path, title: notes[0]!.title, slug: was?.slug ?? slugOf(notes[0]!.title), pages, leftOut };
}

const nameOf = (page: { id: string | null; path: string }) => page.id ?? page.path;

async function nowOf(was: PublishedItem): Promise<PublishedNow> {
  const none = { changed: 0, added: 0, gone: 0, missing: false, locked: false };
  const item = await whereNow(was);
  try {
    const { pages } = await source({ kind: item.kind, path: item.path, subpages: item.subpages, skip: item.skip });
    const now = new Map(pages.map((p) => [nameOf(p), p.mark]));
    return {
      ...item,
      ...none,
      changed: item.pages.filter((p) => now.has(nameOf(p)) && now.get(nameOf(p)) !== p.mark).length,
      added: pages.filter((p) => !item.pages.some((old) => nameOf(old) === nameOf(p))).length,
      gone: item.pages.filter((p) => !now.has(nameOf(p))).length,
    };
  } catch (err) {
    const locked = err instanceof Error && err.message.includes("locked");
    return { ...item, ...none, missing: !locked, locked };
  }
}

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
let looks = 0;

export const previewApi: PublishApi = {
  source,
  published: async () => ({ site, items: await Promise.all(items.map(nowOf)) }),
  account: async () => ({ signedIn: true, login: "ada", suggested: "published-notes", site }),
  async createSite(name) {
    await wait(400);
    // A name with "public" in it plays a free account, which has to choose.
    if (name.includes("public")) return { result: "needsPublic", repo: `ada/${name}`, said: "Your current plan does not support GitHub Pages for this repository." };
    site = { repo: `ada/${name}`, url: `https://ada.github.io/${name}/`, public: false, mark: "preview" };
    return { result: "ready", site };
  },
  useSite: (repo) => previewApi.createSite(repo.split("/").pop() ?? repo),
  async makePublic(repo) {
    site = { repo, url: `https://ada.github.io/${repo.split("/").pop()}/`, public: true, mark: "preview" };
    return { result: "ready", site };
  },
  again: (repo) => previewApi.makePublic(repo),
  async send(send) {
    await wait(400);
    const item: PublishedItem = { id: send.id ?? `item-${Date.now()}`, kind: send.ask.kind, path: send.ask.path, title: send.title, slug: send.slug, subpages: send.ask.subpages, skip: send.ask.skip, listed: send.listed, pages: send.pages, pictures: send.files.filter((f) => f.path.includes("/files/")).map((f) => f.path.split("/").pop()!), at: new Date().toISOString() };
    items = [...items.filter((i) => i.id !== item.id), item];
    looks = 0;
    return item;
  },
  async takeBack(id) {
    items = items.filter((i) => i.id !== id);
  },
  live: async () => ({ state: ++looks > 1 ? "live" : "building", said: null }),
};
