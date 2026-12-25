// One commit in the history feed (or a run of small saves, which opens into
// its commits): its time, what happened to what, its author
// and badges. Opening it fetches the files it changed (only then) and shows
// each note's text changes, with the details that changed named; a note's title
// opens it while it still exists. In the desktop app an opened change can be
// undone as a new commit, or the whole vault put back to it.

import { useEffect, useState } from "react";

import { FoldBox } from "../../lib/FoldBox";
import type { ChangedFile, CommitInfo, VaultClient } from "../../lib/vault/types";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { Icon } from "../../ui/Icon";
import { ErrorLine } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { Words } from "../../ui/Words";
import { whoOf, type Entry } from "../history/entries";
import { VersionName, WhoDot } from "../history/EntryRow";
import { undoImport } from "../import/job";
import { writeEverythingOrStop } from "../workspace/page/before-exit";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { usePlaceState } from "../workspace/place-state";
import { takeBack } from "../workspace/take-back";
import { describeChange, whoAndWhy } from "./change-words";
import { filesOf, knownFiles } from "./changed-files";
import { FileChange } from "./FileChange";
import { clock } from "./group";
import { showSession } from "./session-request";
import { undoTheUndo } from "./session-undo";
import { message } from "./store";
import { Pill, QUIET } from "./ui";
import { count, splitSummary } from "./words";
import { undoCommitted } from "../workspace/undo";

/** Most files drawn at first for a commit that touched many. */
const FIRST_FILES = 8;

const ROW = "group flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-panel";

/** Who made a change: the dot in an agent's own colour, and the name. */
function MadeBy({ commit }: { commit: CommitInfo }) {
  const who = whoOf(commit);
  const name = who.kind === "agent" ? who.name : commit.author || who.name;
  return (
    <span title={who.kind === "agent" ? `Agent: ${name}` : undefined} className="flex max-w-[10rem] items-center gap-1.5 text-12 text-muted">
      <WhoDot who={who} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Small saves of one page close together, as one row that opens into each of them. */
export function SavesRow({ entry, undone }: { entry: Entry; undone: ReadonlySet<string> }) {
  const [open, setOpen] = useState(false);
  const { version, versions, words } = entry;
  return (
    <li className="rounded-md">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={`${new Date(versions.at(-1)!.time).toLocaleString()} to ${new Date(version.time).toLocaleString()}`} className={ROW}>
        <span className="w-16 shrink-0 whitespace-nowrap text-12 tabular-nums text-muted">{clock(version.time)}</span>
        <Icon name={words.icon} className="size-[15px] shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate text-13">
          <span className="font-medium">{words.subject}</span>
          <span className="ml-2 text-muted">
            {words.action} · {versions.length} saves
          </span>
        </span>
        <MadeBy commit={version} />
        <Icon name="chevron" className={`size-3.5 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ul className="space-y-px pl-5">
          {versions.map((commit) => (
            <CommitRow key={commit.id} commit={commit} undone={undone.has(commit.id)} author={false} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** `author` false leaves out who made it, for lists that already say (a session's). */
export function CommitRow({ commit, undone, author = true }: { commit: CommitInfo; undone: boolean; author?: boolean }) {
  const [open, setOpen] = usePlaceState(`change ${commit.id}`, false);
  const change = describeChange(commit.summary);
  // The entry that only gives a name says it by itself.
  const named = Boolean(commit.label) && !commit.summary.startsWith("version: ");
  return (
    <FoldBox as="li" open={open} className="rounded-md">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={new Date(commit.time).toLocaleString()}
        className={ROW}
      >
        <span className="w-16 shrink-0 whitespace-nowrap text-12 tabular-nums text-muted">{clock(commit.time)}</span>
        <Icon name={change.icon} className="size-[15px] shrink-0 text-muted" />
        <span data-change className="min-w-0 flex-1 truncate text-13">
          {named && (
            <span className="mr-2 font-medium">
              <VersionName label={commit.label!} />
            </span>
          )}
          <span className="font-medium">{change.subject}</span>
          {change.action && " "}
          {change.action && (
            <span className="ml-1 text-13 text-muted">
              {change.action}
              {change.detail && ` ${change.detail}`}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {commit.approvedBy && commit.approvedBy !== "autonomous-mode" && <Pill tone="ok">approved by {commit.approvedBy}</Pill>}
          {commit.mode === "autonomous" && <Pill tone="warn" title="Made while agents were set to Autonomous">autonomous</Pill>}
          {commit.undoes && <Pill title="Takes an earlier change back">undo</Pill>}
          {undone && <Pill title="A later change undid this one">undone</Pill>}
          {author && <MadeBy commit={commit} />}
        </span>
        <Icon name="chevron" className={`size-3.5 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <WhoAndWhy commit={commit} />}
      {open && <CommitFiles id={commit.id} />}
      {open && <GoBack commit={commit} undone={undone} />}
    </FoldBox>
  );
}

/** Who made it and why, in a sentence, with a way to the rest of an agent's session. */
function WhoAndWhy({ commit }: { commit: CommitInfo }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 pb-1.5 pl-2 pr-1 text-13 text-muted sm:pl-[5.25rem]">
      <span>{whoAndWhy(commit)}</span>
      {commit.agent && commit.session && (
        <button type="button" className="ui-btn is-quiet is-sm" onClick={() => showSession(commit.session!)}>
          See all it did
        </button>
      )}
    </p>
  );
}

/** Puts back what the undo of `commit` took, from its notice, which outlives the row. */
async function putBack(vault: VaultClient, commit: CommitInfo): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (client !== vault) return;
  try {
    const { conflict } = await undoTheUndo(vault, [commit.id]);
    if (conflict) toast(`Not put back: ${conflict.path} changed since`, "failed");
    else toast(`Put back “${splitSummary(commit.summary).text}”`);
  } catch (err) {
    toast(message(err), "failed");
  }
  await reloadLists();
}

/** The ways back from a change: taking it out alone, as a new commit, and putting the whole vault back to it. One that is
 * undone, or is itself an undo, has only the second. */
function GoBack({ commit, undone }: { commit: CommitInfo; undone: boolean }) {
  const desktop = useWorkspace((s) => s.client?.kind === "vault");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!desktop || commit.merge) return null;
  const undo = async () => {
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    setBusy(true);
    setProblem(null);
    try {
      // A large import takes a while: it says how far it is and can be stopped, as from its own Undo.
      if (commit.op === "import") {
        await undoImport(commit.id, toast);
        setBusy(false);
        return;
      }
      await takeBack(client, commit.id);
      toast(`Undid “${splitSummary(commit.summary).text}”`, { label: "Undo the undo", run: () => void putBack(client, commit) });
      await reloadLists();
    } catch (err) {
      setProblem(message(err));
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-3 pb-3 pl-2 pr-1 sm:pl-[5.25rem]">
      {!undone && !commit.undoes && commit.op !== "init" && (
        <button type="button" className={QUIET} disabled={busy} onClick={() => void undo()}>
          <Words room="Undo this change">{busy ? "Undoing…" : "Undo this change"}</Words>
        </button>
      )}
      <RestoreVault commit={commit} />
      {problem && (
        <span role="alert" className="text-13 text-(--kr-bad-ink)">
          {problem}
        </span>
      )}
    </div>
  );
}

/** Puts the whole vault back as it was after this change, as one change
 * that Undo takes back; pages made since go to the trash. */
function RestoreVault({ commit }: { commit: CommitInfo }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const restore = async () => {
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    setBusy(true);
    try {
      await writeEverythingOrStop();
      const done = await client.restoreVault(commit.id);
      await reloadLists();
      const when = new Date(commit.time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      const changed = done.written.length + done.trashed.length;
      toast(`Restored the vault to ${when}: ${changed === 0 ? "nothing had changed" : `${count(changed, "file")} changed`}`, undoCommitted(done.commit, { said: "The vault is as it was before you restored it" }));
    } catch (err) {
      toast(message(err), "failed");
    }
    setBusy(false);
    setAsking(false);
  };
  return (
    <>
      <button type="button" className={QUIET} disabled={busy} onClick={() => setAsking(true)}>
        Restore everything to this point…
      </button>
      {asking && (
        <ConfirmDialog title="Restore everything to this point?" confirm="Restore everything" busy={busy} onConfirm={() => void restore()} onClose={() => setAsking(false)}>
          <p>Every file in the vault goes back to how it was after this change. Anything made since goes to the trash, where it can be restored. Your settings (agent mode, limits, backup) stay as they are now.</p>
          <p>It is one change: Undo takes it all back.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** The files a commit changed, each with how it changed. */
export function CommitFiles({ id, className = "space-y-2 pb-3 pl-2 pr-1 sm:pl-[5.25rem]" }: { id: string; className?: string }) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const [files, setFiles] = useState<ChangedFile[] | null>(() => knownFiles(client, id));
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!client || files) return;
    let live = true;
    setError(null);
    filesOf(client, id).then(
      (found) => live && setFiles(found),
      (err: unknown) => live && setError(message(err)),
    );
    return () => {
      live = false;
    };
  }, [client, id, files, round]);

  if (error) return <ErrorLine className={className} message={`Could not read this change: ${error}`} onRetry={() => setRound((n) => n + 1)} />;
  if (!files) return <Wait className={className} label="Reading the change" />;
  if (files.length === 0) return <p className={`${className} text-13 text-muted`}>No files changed.</p>;
  const shown = all ? files : files.slice(0, FIRST_FILES);
  const byPath = new Map(notes.map((n) => [n.path, n]));
  return (
    <FoldBox open stage={all} head="box" data-fold-body="" className={className}>
      {shown.map((file) => (
        <FileChange key={file.path} file={file} note={byPath.get(file.path)} withSource={files.some((f) => f.path === file.path.replace(/\.svg$/, "") && f.before !== f.after)} />
      ))}
      {files.length > shown.length && (
        <button type="button" className={QUIET} onClick={() => setAll(true)}>
          Show {count(files.length - shown.length, "more file")}
        </button>
      )}
    </FoldBox>
  );
}
