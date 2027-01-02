// The publish dialog's work: read what may go out, build the pages, set the
// repository up, send exactly what was shown, and look until it can be seen.

import { useCallback, useEffect, useRef, useState } from "react";

import type { VaultClient } from "../../lib/vault/types";
import { shortAuthors, shorten, workOf } from "../references/labels";
import { flushOpenPage } from "../workspace/page/open-page";
import { NotSavedError } from "../workspace/page/not-saved";
import { useWorkspace } from "../workspace/store";
import { publishApi, troubleOf, type Trouble } from "./api";
import { goesAs, wentWhole } from "./model";
import { itemAt, usePublish, type PublishRequest } from "./request";
import type { Around, SiteBuild } from "./site/build";
import type { Published, PublishAccount, PublishedNow, PublishSource, SiteLive, SiteSetup } from "./types";

/** What the person chose about it. */
export interface Choices {
  subpages: boolean;
  skip: string[];
  listed: boolean;
}

export interface Ready {
  source: PublishSource;
  build: SiteBuild;
  published: Published;
  account: PublishAccount;
  item: PublishedNow | undefined;
}

export type Doing = "reading" | "setting-up" | "sending" | "taking-back" | null;

/** How often and how many times GitHub is asked whether the pages are up. */
const LOOK_MS = 5_000;
const LOOKS = 60;

const found = (published: Published, request: PublishRequest) => (request.id ? published.items.find((i) => i.id === request.id) : itemAt(published, request.path));

/** Everything the preview needs, read fresh: what waits in an open page is saved first, so the preview shows the last words. */
async function prepare(request: PublishRequest, chosen: Choices | null): Promise<{ ready: Ready; choices: Choices }> {
  const left = await flushOpenPage();
  if (left.length > 0) throw new NotSavedError(left);
  const api = await publishApi();
  const [published, account] = await Promise.all([api.published(), api.account()]);
  usePublish.setState({ published });
  const item = found(published, request);
  const choices = chosen ?? { subpages: item ? wentWhole(item) : request.kind === "project", skip: item?.skip ?? [], listed: item?.listed ?? false };
  const source = await api.source({ kind: goesAs(item?.kind ?? request.kind, choices.subpages), path: item?.missing === false ? item.path : request.path, subpages: choices.subpages, skip: choices.skip });
  return { ready: await built({ source, published, account, item }, choices), choices };
}

/** A deck is read as the deck it is, and a diagram as the picture kept beside it; everything else is a picture. */
async function bytesAt(client: VaultClient, path: string): Promise<Uint8Array> {
  if (path.endsWith(".deck")) return new TextEncoder().encode((await client.deck(path)).text);
  if (!path.endsWith(".drawio.svg")) return client.readAsset(path);
  const svg = await client.diagramPreview(path.slice(0, -".svg".length));
  if (!svg) throw new Error("This diagram has no picture yet");
  return new TextEncoder().encode(svg);
}

/** Who and when a cited work is, as the page shows it. Read only for pages that may cite; a list that cannot be read leaves the keys as they are written. */
async function citing(source: PublishSource, client: VaultClient): Promise<Around["cite"]> {
  if (!source.pages.some((page) => /(^|[^\w])@\w/.test(page.body))) return undefined;
  const bib = await client.bibliography().catch(() => null);
  if (!bib) return undefined;
  const works = new Map([...bib.external].reverse().concat(bib.managed).flatMap((file) => [...file.entries].reverse().map((entry) => [entry.key.toLowerCase(), workOf(entry)] as const)));
  return (key) => {
    const work = works.get(key.toLowerCase());
    return work ? { who: shortAuthors(work) || shorten(work.title, 40) || key, year: work.year, title: work.title } : null;
  };
}

/** The finished pages of what was read. */
async function built(read: Omit<Ready, "build">, choices: Choices): Promise<Ready> {
  const client = useWorkspace.getState().client;
  if (!client) throw new Error("No vault is open");
  const [assets, diagrams, cite, site] = await Promise.all([client.assets(), client.diagrams(), citing(read.source, client), import("./site/build")]);
  const build = await site.buildSite(read.source, {
    siteUrl: read.account.site?.url ?? null,
    listed: choices.listed,
    published: read.published.items.filter((i) => i.id !== read.item?.id),
    readAsset: (path) => bytesAt(client, path),
    files: [...assets.map((a) => a.path), ...diagrams.map((d) => d.path)],
    ...(cite ? { cite } : {}),
    chart: async (tag, view) => {
      const [{ savedChart }, { chartPicture }, { numbersOf }] = await Promise.all([import("../tags/views/chart/saved"), import("../tags/views/chart/picture"), import("../tags/views/chart/data")]);
      const found = await savedChart(client, tag, view);
      const svg = found && chartPicture(found.data, found.view.name);
      return found && svg ? { name: `${found.view.name} of #${found.tag}`, svg, numbers: numbersOf(found.data) } : null;
    },
  });
  return { ...read, build };
}

export function usePublishing(request: PublishRequest) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [doing, setDoing] = useState<Doing>("reading");
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [setup, setSetup] = useState<Exclude<SiteSetup, { result: "ready" }> | null>(null);
  const [live, setLive] = useState<SiteLive | null>(null);
  const [done, setDone] = useState(false);
  // Only the last reading counts, and none once the dialog is gone.
  const turn = useRef(0);

  const read = useCallback(
    async (chosen: Choices | null) => {
      const mine = ++turn.current;
      setDoing("reading");
      setTrouble(null);
      try {
        const next = await prepare(request, chosen);
        if (mine !== turn.current) return;
        setReady(next.ready);
        setChoices(next.choices);
      } catch (err) {
        if (mine === turn.current) setTrouble(troubleOf(err));
      }
      if (mine === turn.current) setDoing(null);
    },
    [request],
  );

  useEffect(() => {
    void read(null);
    return () => {
      turn.current++;
    };
  }, [read]);

  /** Another choice: the pages are built again, and what was shown stays until then. */
  const choose = (change: Partial<Choices>) => {
    if (!choices) return;
    const next = { ...choices, ...change };
    setChoices(next);
    void read(next);
  };

  /** Asks until the pages can be seen, or it is no use to go on. */
  const watch = async (mine: number) => {
    const api = await publishApi();
    for (let i = 0; i < LOOKS && mine === turn.current; i++) {
      const seen = await api.live().catch((): SiteLive => ({ state: "unknown", said: null }));
      if (mine !== turn.current) return;
      setLive(seen);
      if (seen.state === "live" || seen.state === "failed") return;
      await new Promise((go) => setTimeout(go, LOOK_MS));
    }
  };

  const run = async (what: Exclude<Doing, null | "reading">, job: (mine: number) => Promise<void>) => {
    const mine = ++turn.current;
    setDoing(what);
    setTrouble(null);
    try {
      await job(mine);
    } catch (err) {
      if (mine === turn.current) setTrouble(troubleOf(err));
    }
    if (mine === turn.current) setDoing(null);
  };

  /** Sets the repository up, then sends what is shown. The pages are built once more for their address, from the same text: nothing is read again, so nothing can go out that was not seen. */
  const setUp = (job: (api: Awaited<ReturnType<typeof publishApi>>) => Promise<SiteSetup>) =>
    run("setting-up", async (mine) => {
      const answer = await job(await publishApi());
      if (mine !== turn.current) return;
      if (answer.result !== "ready") return setSetup(answer);
      setSetup(null);
      if (!ready || !choices) return;
      const next = await built({ ...ready, account: { ...ready.account, site: answer.site } }, choices);
      if (mine !== turn.current) return;
      setReady(next);
      setDoing("sending");
      await sendNow(next, choices, mine);
    });

  const sendNow = async ({ source, build, item }: Ready, chosen: Choices, mine: number) => {
    const api = await publishApi();
    await api.send({
      id: item?.id ?? null,
      ask: { kind: source.kind, path: source.path, subpages: chosen.subpages, skip: chosen.skip },
      title: source.title,
      slug: source.slug,
      listed: chosen.listed,
      pages: build.pages.map((p) => p.page),
      files: build.files,
    });
    const published = await usePublish.getState().load();
    if (mine !== turn.current) return;
    setReady({ source, build, published, account: { ...(ready?.account ?? (await api.account())), site: published.site }, item: published.items.find((i) => i.slug === source.slug) });
    setDone(true);
    setLive({ state: "building", said: null });
    void watch(mine);
  };

  const send = () => (ready && choices ? run("sending", (mine) => sendNow(ready, choices, mine)) : Promise.resolve());

  return { ready, choices, doing, trouble, setup, live, done, choose, setUp, send, retry: () => void read(choices), cancelSetup: () => setSetup(null) };
}
