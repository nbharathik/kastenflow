// The LaTeX home: the documents in the vault as one list, with the keys, the
// menu and the find field every list has, and the button that starts one.

import { useEffect, useMemo, useRef, useState } from "react";

import { projectOfPath } from "../../features/diagrams/names";
import { projectTitle } from "../../features/boards/store";
import { usePlaceState } from "../../features/workspace/place-state";
import { howFrom, useWorkspace } from "../../features/workspace/store";
import type { MenuEntry } from "../../shell/menu-types";
import { openEntries } from "../../shell/open-menu";
import { PointMenu } from "../../shell/PointMenu";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { RowMore } from "../../ui/RowMore";
import { SearchField } from "../../ui/SearchField";
import { EmptyState, ErrorState } from "../../ui/States";
import { useListField, useListKeys } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";
import { newDocument } from "./actions";
import { titleOfFile } from "../off";
import { type LatexBackend, sentence } from "./backend";
import { rememberDocs } from "./docs-cache";
import { LATEX_VIEW } from "./manifest";
import type { LatexDoc } from "./types";

/** Its folder's name, where that says more than its title. */
const folderName = ({ folder, title }: LatexDoc): string[] => {
  const name = titleOfFile(folder);
  return name.toLowerCase() === title.trim().toLowerCase() ? [] : [name];
};

const add = () => void newDocument();
const MORE: MenuEntry[] = [
  { label: "New report", icon: <Icon name="notebook" className="size-4" />, onSelect: () => void newDocument("report") },
  { label: "New slides", icon: <Icon name="present" className="size-4" />, onSelect: () => void newDocument("beamer") },
];

export function DocList({ backend }: { backend: LatexBackend }) {
  const notes = useWorkspace((s) => s.notes);
  const [docs, setDocs] = useState<LatexDoc[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [query, setQuery] = usePlaceState("query", "");
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stale = false;
    setProblem(null);
    backend
      .docs()
      .then((list) => {
        if (stale) return;
        rememberDocs(list);
        setDocs(list);
      })
      .catch((err: unknown) => {
        if (!stale) setProblem(sentence(err));
      });
    return () => {
      stale = true;
    };
  }, [backend, again]);

  const words = query.trim().toLowerCase();
  const shown = useMemo(() => (docs ?? []).filter((doc) => !words || `${doc.title} ${doc.folder}`.toLowerCase().includes(words)), [docs, words]);
  const rows = useMemo(() => shown.map((doc) => doc.mainPath), [shown]);
  const titleOf = (path: string) => docs?.find((doc) => doc.mainPath === path)?.title ?? "";
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (path, event) => useWorkspace.getState().go({ view: LATEX_VIEW, path }, howFrom(event)),
    onNew: add,
    onFilter: () => field.current?.focus(),
    onMenu: (path, at) => setMenu({ path, ...at }),
    textOf: titleOf,
  });
  const typing = useListField(keys);
  const some = docs !== null && docs.length > 0;

  return (
    <ViewFrame
      title="LaTeX"
      className="min-h-full pb-24"
      count={docs?.length || undefined}
      actions={some ? [{ id: "new", label: "New document", icon: "plus", text: true, keys: "C", onSelect: add }] : []}
      more={MORE}
    >
      {problem && !docs && <ErrorState title="The documents could not be read" message={problem} onRetry={() => setAgain((n) => n + 1)} />}
      {!problem && !docs && <Wait label="Looking for documents" view />}
      {docs?.length === 0 && <EmptyState icon="sigma" title="No LaTeX documents yet" text="Write one, and its PDF is built beside it as you type." action={{ main: true, label: "New document", run: add }} />}
      {some && (
        <div className="ui-tools">
          <SearchField value={query} onChange={setQuery} placeholder="Find a document" main field={field} input={typing} />
        </div>
      )}
      {some && shown.length === 0 && <p className="mt-10 text-center text-14 text-muted">No document matches.</p>}
      {shown.length > 0 && (
        <RowList label="LaTeX documents" keys={keys}>
          {shown.map((doc) => {
            const project = projectOfPath(doc.folder);
            return (
              <Row
                key={doc.mainPath}
                id={doc.mainPath}
                title={doc.title}
                mark={<Icon name="sigma" className="size-4 text-muted" />}
                facts={[...(project ? [projectTitle(notes, project)] : []), ...folderName(doc)]}
                actions={<RowMore id={doc.mainPath} title={doc.title} />}
              />
            );
          })}
        </RowList>
      )}
      {menu && <PointMenu x={menu.x} y={menu.y} label={titleOf(menu.path)} items={openEntries({ view: LATEX_VIEW, path: menu.path })} onClose={() => setMenu(null)} />}
    </ViewFrame>
  );
}
