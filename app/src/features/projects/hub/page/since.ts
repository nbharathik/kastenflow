// What agents made, changed and did in each project since the person last had
// it in front of them. Read from the vault's history once while the page of
// projects is open, when the window is at rest; never the person's own work.

import { useEffect, useMemo, useState } from "react";

import { addDays, dayFrom, isoDay } from "../../../../lib/dates";
import type { Happened, HappenedPage } from "../../../../lib/vault/happened-types";
import type { VaultClient } from "../../../../lib/vault/types";
import { useWorkspace } from "../../../workspace/store";
import type { ProjectItem } from "./item";
import { lookedAt } from "./looked";

export interface SinceThing {
  path: string;
  title: string;
  icon: string | null;
  kind: string;
  did: "added" | "changed" | "done";
  at: number;
  /** Who did it, by name. */
  agents: readonly string[];
}
export interface Since {
  /** "1 page added, 2 to-dos done". */
  text: string;
  /** Newest first. */
  list: readonly SinceThing[];
}

/** Never read further back than this. */
export const MOST_DAYS = 30;
/** An answer stands for so long when the page is opened again. */
const STANDS_MS = 5 * 60_000;
/** The page is drawn first. */
const REST_MS = 1200;

const NOUNS: Readonly<Record<string, string>> = { card: "card", board: "whiteboard", deck: "deck", diagram: "diagram", latex: "document" };
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function textOf(list: readonly SinceThing[]): string {
  const added = new Map<string, number>();
  for (const { did, kind } of list) if (did === "added") added.set(NOUNS[kind] ?? "page", (added.get(NOUNS[kind] ?? "page") ?? 0) + 1);
  const changed = list.filter((t) => t.did === "changed").length;
  const done = list.filter((t) => t.did === "done").length;
  return [...[...added].map(([noun, n]) => `${count(n, noun)} added`), ...(changed > 0 ? [`${changed} changed`] : []), ...(done > 0 ? [`${count(done, "to-do")} done`] : [])].join(", ");
}

/** What of `happened` is news in each project; projects without any are not in it. */
export function sinceOf(happened: Happened, looked: (folder: string) => number): Map<string, Since> {
  const lists = new Map<string, SinceThing[]>();
  const push = (folder: string | null, thing: SinceThing) => {
    if (!folder || thing.at <= looked(folder)) return;
    lists.set(folder, [...(lists.get(folder) ?? []), thing]);
  };
  const pages = (from: readonly HappenedPage[], did: "added" | "changed") => {
    for (const { path, title, icon, kind, project, at, by, agents } of from) if (by !== "you") push(project, { path, title, icon, kind, did, at, agents });
  };
  pages(happened.written, "added");
  pages(happened.changed, "changed");
  for (const { path, text, project, at, agent, task } of happened.done) if (agent) push(project, { path, title: text, icon: null, kind: task ? "card" : "page", did: "done", at, agents: [agent] });
  return new Map([...lists].map(([folder, list]) => [folder, { text: textOf(list), list: list.sort((a, b) => b.at - a.at) }]));
}

let last: { client: VaultClient; at: number; from: string; answer: Promise<Happened> } | null = null;

function ask(client: VaultClient, from: string): Promise<Happened> {
  if (last && last.client === client && last.from <= from && Date.now() - last.at < STANDS_MS) return last.answer;
  const answer = client.happened({ since: from });
  last = { client, at: Date.now(), from, answer };
  answer.catch(() => {
    if (last?.answer === answer) last = null;
  });
  return answer;
}

const NONE: ReadonlyMap<string, Since> = new Map();

export function useSince(items: readonly ProjectItem[]): ReadonlyMap<string, Since> {
  const client = useWorkspace((s) => s.client);
  const [read, setRead] = useState<{ client: VaultClient; news: ReadonlyMap<string, Since> } | null>(null);
  const folders = useMemo(() => items.filter((i) => !i.s.archived).map((i) => i.folder), [items]);
  const any = folders.length > 0;
  useEffect(() => {
    if (!client || !any || typeof client.happened !== "function") return;
    let live = true;
    const timer = setTimeout(() => {
      const looked = lookedAt();
      const first = isoDay(new Date(Math.min(...folders.map(looked))));
      const least = addDays(dayFrom(0), -MOST_DAYS);
      // News are extra: without an answer the page says nothing of them.
      ask(client, first < least ? least : first).then(
        (happened) => live && setRead({ client, news: sinceOf(happened, looked) }),
        () => {},
      );
    }, REST_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // Once for each time the page is opened: the list of projects moving is no reason to read the history again.
  }, [client, any]);
  return read && read.client === client ? read.news : NONE;
}
