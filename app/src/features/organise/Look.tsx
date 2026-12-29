// A look at the pages behind a change, for reading only: one page, or for a
// merge (and whatever else joins two pages) both beside each other.

import { useEffect, useState } from "react";

import type { PlanChange } from "../../lib/vault/plan-types";
import { IconButton } from "../../ui/Button";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { ReadableText } from "../panel/history/ReadableText";
import { useWorkspace } from "../workspace/store";
import { pagesOf, type PlanView, wordsOf } from "./model";

/** As much of a page as is drawn: enough to know it by. */
const MOST = 20_000;
/** The pages side by side; a merge of more shows the first ones and what they go into. */
const BESIDE = 3;

type Read = { body: string } | { problem: string };

export function Look({ change, view, onClose }: { change: PlanChange; view: PlanView; onClose(): void }) {
  const client = useWorkspace((s) => s.client);
  const [read, setRead] = useState<Readonly<Record<string, Read>>>({});
  const all = pagesOf(change);
  const paths = all.length > BESIDE ? [...all.slice(0, BESIDE - 1), all.at(-1)!] : all;
  const wanted = paths.filter((path) => !read[path] && view.nameOf(path) && !path.startsWith("new:")).join("\n");

  useEffect(() => {
    if (!client || !wanted) return;
    let live = true;
    for (const path of wanted.split("\n")) {
      client.read(path).then(
        ({ text }) => live && setRead((now) => ({ ...now, [path]: { body: splitFrontmatter(text).body } })),
        (err: unknown) => live && setRead((now) => ({ ...now, [path]: { problem: err instanceof Error ? err.message : String(err) } })),
      );
    }
    return () => {
      live = false;
    };
  }, [client, wanted]);

  const page = (path: string) => {
    if (path.startsWith("new:")) return <p className="text-muted">A new page.</p>;
    const one = read[path];
    if (!one) return null;
    if ("problem" in one) return <p className="text-muted">{one.problem}</p>;
    if (!one.body.trim()) return <p className="text-muted">Nothing is written in it.</p>;
    return <ReadableText markdown={one.body.length > MOST ? `${one.body.slice(0, MOST)}…` : one.body} />;
  };
  const made = change.do === "new_page" ? change : null;
  return (
    <section aria-label={`A look at ${wordsOf(change, view, true)}`} className="or-look">
      <header>
        <p className="min-w-0 flex-1 truncate">{wordsOf(change, view, true)}</p>
        <IconButton icon="close" size="sm" label="Close the look" onClick={onClose} />
      </header>
      <div className="or-pages">
        {made && (
          <article tabIndex={0} aria-label={made.title}>
            <h3>{made.title}</h3>
            {made.body?.trim() ? <ReadableText markdown={made.body} /> : <p className="text-muted">A new page, with nothing written in it yet.</p>}
          </article>
        )}
        {paths.map((path) => (
          <article key={path} tabIndex={0} aria-label={view.nameOf(path)}>
            <h3>{view.nameOf(path)}</h3>
            {page(path)}
          </article>
        ))}
      </div>
    </section>
  );
}
