// Collections: searches kept under a name. A list of them on the left and the
// one that is open on the right, with a way to start a new one or begin from
// an example. A collection is a file in the vault's views folder; this view
// only reads them and asks the core to change them.

import "../dashboard/dashboard.css";

import { useState } from "react";

import type { Collection } from "../../lib/vault/collection-types";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/States";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { SideEdge } from "../../ui/SideEdge";
import { ErrorLine } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { useWorkspace } from "../workspace/store";
import { CollectionPane } from "./CollectionPane";
import { missingExamples, type CollectionExample } from "./examples";
import { collectionIcon } from "./icon";
import { openCollection, useCollectionRequests } from "./requests";
import { SaveCollectionDialog } from "./SaveDialog";
import { collectionAt, useCollections } from "./use-collections";

const BLANK = { edits: { query: "" }, name: "", dropped: [] as string[] };

export function CollectionsView({ path }: { path?: string }) {
  const { list, error, reload } = useCollections();
  const pending = useCollectionRequests((s) => s.pending);
  const [creating, setCreating] = useState(false);
  const found = collectionAt(list, path);
  const open = found ?? (path ? undefined : list?.[0]);

  const start = async (example: CollectionExample) => {
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    try {
      openCollection((await client.createCollection(example.name, example.edits)).path);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };

  const examples = list ? missingExamples(list) : [];
  return (
    <ViewFrame title="Collections" width="full" count={list?.length || undefined} actions={list && list.length > 0 ? [{ id: "new", label: "New collection", icon: "plus", text: true, onSelect: () => setCreating(true) }] : undefined}>
      <div className="@container flex min-h-0 flex-1">
      <nav aria-label="Collections" className="kasten-collections-list relative flex w-[var(--side-collections,16rem)] shrink-0 @max-3xl:w-[var(--side-collections,11rem)] border-r border-line">
        <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3" data-keep-scroll="collections">
        {list === null && <Wait label="Reading your collections" />}
        {error && <ErrorLine className="px-1" message={`The collections could not be read: ${error}`} safe="Their files are unchanged." onRetry={reload} />}
        <ul className="space-y-0.5">
          {list?.map((c) => (
            <li key={c.path}>
              <ListEntry collection={c} current={open?.path === c.path} />
            </li>
          ))}
        </ul>
        {examples.length > 0 && (
          <section aria-label="Start from an example" className={list && list.length > 0 ? "border-t border-line pt-3" : ""}>
            <h2 className="px-1 text-12 font-medium text-muted">Start from an example</h2>
            <ul className="mt-1 space-y-0.5">
              {examples.map((example) => (
                <li key={example.id}>
                  <button type="button" onClick={() => void start(example)} className="w-full rounded px-2 py-1.5 text-left hover:bg-hover" title={example.about}>
                    <span className="block text-13 font-medium">{example.name}</span>
                    <span className="block text-12 text-muted">{example.about}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>
        <SideEdge of="collections" label="Resize the list" edge="right" min={160} max={480} rest={400} />
      </nav>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
        {open ? (
          <CollectionPane key={open.path} collection={open} />
        ) : path && list ? (
          <div className="m-auto max-w-sm text-center">
            <p className="text-16 font-medium">That collection is not here any more.</p>
            <p className="mt-1 text-14 text-muted">It may have been renamed or moved to the trash.</p>
            <Button className="mt-4" onClick={() => useWorkspace.getState().go({ view: "collections" })}>
              See the collections
            </Button>
          </div>
        ) : list ? (
          // Its button is in the bar once there is one.
          list.length === 0 ? <Empty onNew={() => setCreating(true)} /> : <EmptyState icon="bookmark" title="Choose a collection at the left" />
        ) : null}
      </main>
      </div>

      {(creating || pending) && (
        <SaveCollectionDialog
          saved={pending ?? BLANK}
          onClose={() => {
            setCreating(false);
            useCollectionRequests.getState().clear();
          }}
          onSaved={(made) => openCollection(made.path)}
        />
      )}
    </ViewFrame>
  );
}

function ListEntry({ collection, current }: { collection: Collection; current: boolean }) {
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      title={collection.problem ?? collection.name}
      data-tip={collection.problem ? "" : undefined}
      onClick={() => openCollection(collection.path)}
      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-14 hover:bg-hover ${current ? "bg-selected font-medium" : ""}`}
    >
      <IconOrEmoji icon={collectionIcon(collection.icon)} />
      <span className="min-w-0 flex-1 truncate">{collection.name}</span>
      {collection.problem && (
        <span title={collection.problem} className="text-muted">
          <Icon name="alert" className="size-4" />
          <span className="sr-only">Cannot be used</span>
        </span>
      )}
    </button>
  );
}

function Empty({ onNew }: { onNew(): void }) {
  return <EmptyState icon="bookmark" title="No collections yet" text="A collection keeps a search, and follows your notes." action={{ main: true, label: "New collection", run: onNew }} />;
}
