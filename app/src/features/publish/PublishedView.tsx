// What is published: every page, project and deck that is on the web, with
// when it went out and what changed in the vault since.

import "./publish.css";

import { memo, useEffect, useMemo, useState } from "react";

import { openUrl } from "../../lib/api";
import { copyOrSay, said } from "../../lib/said";
import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { EmptyState, ErrorState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { useListKeys } from "../../ui/useListKeys";
import { useWorkspace } from "../workspace/store";
import { troubleOf } from "./api";
import { canUpdate, plural, sinceWords } from "./model";
import { addressOf, usePublish } from "./request";
import { TakeBack } from "./TakeBack";
import type { PublishedNow } from "./types";

const ICONS = { page: "page", project: "project", deck: "present" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const openItem = (item: PublishedNow) => usePublish.getState().ask({ kind: item.kind, path: item.path, title: item.title, id: item.id });

const ItemRow = memo(function ItemRow({ item, link, onTakeBack }: { item: PublishedNow; link: string | null; onTakeBack(item: PublishedNow): void }) {
  const since = sinceWords(item);
  return (
    <Row
      id={item.id}
      title={item.title}
      mark={<Icon name={ICONS[item.kind]} className="size-4" />}
      facts={[
        ...(since ? [<span key="since" className="text-warning">{since}</span>] : []),
        ...(item.pages.length > 1 ? [<span key="pages">{plural(item.pages.length, "page")}</span>] : []),
        <time key="at" dateTime={item.at}>
          {day(item.at)}
        </time>,
      ]}
      actions={
        <>
          {canUpdate(item) && (
            <Button size="sm" onClick={() => openItem(item)}>
              Update
            </Button>
          )}
          {link && <IconButton size="sm" icon="link" label={`Copy the link of ${item.title}`} onClick={() => void copyOrSay(link, "the link").then((ok) => ok && useWorkspace.getState().toast("Copied the link"))} />}
          {link && <IconButton size="sm" icon="external" label={`Open ${item.title} on the web`} onClick={() => void openUrl(link).catch(said("Could not open the page"))} />}
          <IconButton size="sm" icon="undo" label={`Take back ${item.title}`} onClick={() => onTakeBack(item)} />
        </>
      }
    />
  );
});

export function PublishedView() {
  const published = usePublish((s) => s.published);
  // A note that was saved, moved or trashed may have changed what is said here.
  const notes = useWorkspace((s) => s.notes);
  const [problem, setProblem] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [leaving, setLeaving] = useState<PublishedNow | null>(null);

  useEffect(() => {
    let here = true;
    usePublish
      .getState()
      .load()
      .then(
        () => here && setProblem(null),
        (err: unknown) => here && setProblem(troubleOf(err).message),
      );
    return () => {
      here = false;
    };
  }, [notes, turn]);

  const items = useMemo(() => [...(published?.items ?? [])].sort((a, b) => b.at.localeCompare(a.at)), [published]);
  const rows = useMemo(() => items.map((i) => i.id), [items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (id) => openItem(byId.get(id)!),
    actions: { trash: ([id]) => id && setLeaving(byId.get(id) ?? null) },
    textOf: (id) => byId.get(id)?.title ?? "",
  });

  return (
    <ViewFrame title="Published" count={items.length || undefined}>
      {problem && !published ? (
        <ErrorState title="What is published could not be read" message={problem} onRetry={() => setTurn((n) => n + 1)} />
      ) : !published ? (
        <Wait view label="Reading what is published" />
      ) : items.length === 0 ? (
        <EmptyState icon="globe" title="Nothing of yours is on the web." text="“Publish to the web” in the menu of a page or project puts it there, for anyone with the link." />
      ) : (
        <>
          <p className="kasten-publish-site">
            {published.site?.url}
            <span className="text-muted">
              {published.site?.repo}, {published.site?.public ? "a public repository" : "a private repository"}
            </span>
          </p>
          <RowList label="Published" keys={keys}>
            {items.map((item) => (
              <ItemRow key={item.id} item={item} link={addressOf(published, item)} onTakeBack={setLeaving} />
            ))}
          </RowList>
        </>
      )}
      {leaving && <TakeBack item={leaving} publicly={published?.site?.public ?? false} onClose={() => setLeaving(null)} />}
    </ViewFrame>
  );
}
