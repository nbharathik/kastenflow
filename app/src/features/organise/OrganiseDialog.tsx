// "Tidy this project" and "Organise this project": the changes a plan
// proposes, each with a tick, beside the project's tree now and after. Nothing
// is changed until the main button is pressed; then what is ticked is made as
// one change, with one Undo.

import "./organise.css";

import { useEffect, useMemo, useRef, useState } from "react";

import type { CheckedPlan, PlanApplied } from "../../lib/vault/plan-types";
import type { NoteMeta } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Segmented } from "../../ui/Segmented";
import { ErrorState } from "../../ui/States";
import { useDelayed } from "../../ui/useDelayed";
import { useListKeys, useListState } from "../../ui/useListKeys";
import { useReview } from "../review/store";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import { BeforeAfter } from "./BeforeAfter";
import { ChangeList } from "./ChangeList";
import { Look } from "./Look";
import { count, factsOf, groupsOf, pagesOf, type PlanView, REFUSED, ticked, trashOf, viewOf, want, wantFrom, wordsOf } from "./model";
import { type OrganiseRequest, useOrganise } from "./request";
import { TrashFact } from "./TrashFact";
import { treesOf } from "./trees";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const close = () => useOrganise.getState().close();

/** A plan with the notes as they were when it was read: the trees stand still while it is applied. */
interface Loaded {
  checked: CheckedPlan;
  notes: readonly NoteMeta[];
}

function Organise({ request }: { request: OrganiseRequest }) {
  const { project, proposal, mode } = request;
  const client = useWorkspace((s) => s.client);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const late = useDelayed(!loaded && problem === null);

  useEffect(() => {
    if (!client) return;
    let live = true;
    setProblem(null);
    (proposal === undefined ? client.tidyProject(project) : client.checkPlan(proposal)).then(
      (checked) => live && setLoaded({ checked, notes: useWorkspace.getState().notes }),
      (err: unknown) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, [client, project, proposal, tries]);

  const name = useMemo(() => {
    const folder = loaded?.checked.plan.project ?? project;
    return useWorkspace.getState().notes.find((note) => note.kind === "project" && note.project === folder)?.title ?? folder;
  }, [loaded, project]);
  const title = `${mode === "tidy" ? "Tidy" : "Organise"} ${name}`;

  if (loaded && loaded.checked.plan.changes.length > 0) return <PlanDialog loaded={loaded} title={title} name={name} request={request} />;
  if (!loaded && problem === null && !late) return null;
  return (
    <Modal label={title} onClose={close} className="ui-dialog">
      <h2 className="ui-dialog-title">{title}</h2>
      <div className="ui-dialog-body text-13">
        {problem !== null ? (
          <ErrorState title={proposal === undefined ? "Could not look through the project" : "Could not read the plan"} message={problem} onRetry={() => setTries(tries + 1)} />
        ) : loaded ? (
          <p>Nothing to {mode === "tidy" ? "tidy" : "change"}. {factsOf(viewOf(loaded.checked, loaded.notes), 0).split("ticked. ")[1] ?? ""}</p>
        ) : (
          <p role="status" className="text-muted">
            Looking through the pages…
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={close}>Close</Button>
      </footer>
    </Modal>
  );
}

function PlanDialog({ loaded, title, name, request }: { loaded: Loaded; title: string; name: string; request: OrganiseRequest }) {
  const { checked, notes } = loaded;
  const view = useMemo(() => viewOf(checked, notes), [checked, notes]);
  const groups = useMemo(() => groupsOf(view), [view]);
  const [wanted, setWanted] = useState<ReadonlySet<string>>(() => new Set(view.able));
  const picked = useMemo(() => ticked(view, wanted), [view, wanted]);
  const on = useMemo(() => new Set(picked), [picked]);
  // What cannot be made is folded away, unless there is nothing else.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(view.able.length > 0 ? [REFUSED] : []));
  const [peek, setPeek] = useState<string | null>(null);
  const [side, setSide] = useState<"changes" | "trees">("changes");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<PlanApplied | null>(null);

  const rows = useMemo(() => groups.map(({ id, items }) => ({ id, items, folded: folded.has(id) })), [groups, folded]);
  const keys = useListKeys({
    rows,
    pickable: true,
    picked,
    onPicked: (ids) => setWanted(wantFrom(view, wanted, picked, ids)),
    mayPick: (id) => !view.refused.has(id),
    peek,
    onPeek: setPeek,
    // A click goes to a change; Enter looks at its pages, as Space does.
    onOpen: (id, event) => setPeek("key" in event ? (peek === id ? null : id) : peek === null ? null : id),
    onFold: (id, shut) => {
      const next = new Set(folded);
      if (shut) next.add(id);
      else next.delete(id);
      setFolded(next);
    },
    textOf: (id) => wordsOf(view.byId.get(id)!, view),
  });
  useEffect(() => {
    keys.focus();
  }, [keys]);

  const current = useListState(keys, (s) => s.current);
  const trees = useMemo(() => treesOf(view, picked, notes), [view, picked, notes]);
  // The pages of the current change, also while it is not ticked.
  const lit = useMemo(() => {
    const change = current === null ? undefined : view.byId.get(current);
    if (!change) return new Set<string>();
    const split = change.do === "split" ? (change.headings ?? ["all"]).map((_, n) => `${change.path}#${n}`) : [];
    return new Set([...pagesOf(change), `new:${change.id}`, ...split]);
  }, [current, view]);
  const goTo = useRef((id: string) => {
    if (keys.shape.at.has(id)) keys.goTo(id);
  }).current;
  const trash = useMemo(() => trashOf(view, picked, notes).map((path) => view.nameOf(path)), [view, picked, notes]);

  const make = async () => {
    const { client, toast } = useWorkspace.getState();
    if (!client || busy || picked.length === 0) return;
    setBusy(true);
    setProblem(null);
    try {
      const applied = await client.applyPlan(request.proposal === undefined ? { plan: checked.plan } : { proposal: request.proposal }, picked);
      if (request.proposal !== undefined) {
        useReview.getState().drop(request.proposal);
        void useReview.getState().refresh();
      }
      if (applied.made.length > 0) {
        const verb = request.mode === "tidy" ? "Tidied" : "Organised";
        toast(`${verb} “${name}”: ${count(applied.made.length, "change")}`, undoCommitted(applied.commit, { said: `“${name}” is as it was before` }));
        await reloadLists();
      }
      if (applied.left.length > 0) setDone(applied);
      else close();
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) return <LeftOut done={done} view={view} title={title} />;
  const looked = peek === null ? undefined : view.byId.get(peek);
  const endLook = () => {
    setPeek(null);
    keys.focus();
  };
  // The dialog hears Escape before the list does, so it closes the look first, and the ticks are never let go.
  return (
    <Modal label={title} onClose={looked ? endLook : close} className="or-dialog">
      <header className="or-head">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-16 font-semibold" title={title}>
            {title}
          </h2>
          <p role="status" className="text-12 text-muted">
            {factsOf(view, picked.length)}
          </p>
        </div>
        <Segmented
          label="What to show"
          className="or-sides"
          value={side}
          choices={[
            { value: "changes", label: "Changes" },
            { value: "trees", label: "Before and after" },
          ]}
          onChange={setSide}
        />
      </header>
      <div className="or-body" data-side={side} data-looking={looked ? "" : undefined}>
        <div className="or-changes">
          <ChangeList view={view} groups={groups} folded={folded} on={on} keys={keys} onTick={(ids, tick) => setWanted(want(view, wanted, ids, tick))} />
        </div>
        <div className="or-beside">
          <BeforeAfter trees={trees} lit={lit} onPick={goTo} />
          {looked && <Look change={looked} view={view} onClose={endLook} />}
        </div>
      </div>
      <footer className="or-foot">
        <div className="min-w-0 flex-1 text-12 text-muted">
          {problem !== null ? (
            <p role="alert" className="text-danger">
              Nothing was changed: {problem}
            </p>
          ) : (
            <TrashFact titles={trash} />
          )}
        </div>
        <Button onClick={close}>Cancel</Button>
        <Button tone="primary" disabled={busy || picked.length === 0} onClick={() => void make()}>
          {busy ? "Making the changes…" : picked.length === 0 ? "Make the changes" : `Make ${count(picked.length, "change")}`}
        </Button>
      </footer>
    </Modal>
  );
}

/** What was ticked and not made, each with its reason: it changed between looking and pressing. */
function LeftOut({ done, view, title }: { done: PlanApplied; view: PlanView; title: string }) {
  return (
    <Modal label={title} onClose={close} className="ui-dialog">
      <h2 className="ui-dialog-title">{done.made.length === 0 ? "Nothing was changed" : `Made ${count(done.made.length, "change")}`}</h2>
      <div className="ui-dialog-body text-13">
        <p>{done.left.length === 1 ? "One was left out:" : `${done.left.length} were left out:`}</p>
        <ul className="or-left">
          {done.left.map(({ id, why }) => (
            <li key={id}>
              {view.byId.has(id) ? wordsOf(view.byId.get(id)!, view, true) : id}
              <span>{why}</span>
            </li>
          ))}
        </ul>
      </div>
      <footer className="ui-dialog-foot">
        <Button tone="primary" autoFocus onClick={close}>
          Close
        </Button>
      </footer>
    </Modal>
  );
}

/** The dialog for what is asked, new for each request. */
export default function OrganiseDialog() {
  const request = useOrganise((s) => s.request);
  return request && <Organise key={`${request.project} ${request.proposal ?? ""}`} request={request} />;
}
