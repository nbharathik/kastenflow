// A project as a bundle: a folder outside the vault that holds the project's
// pages, boards, decks, pictures, PDFs, tag schemas and the cited works'
// entries, with a manifest. One of the choices of the export window
// (`features/export/window/`): what would go in shows before any file is
// written, with what a bundle never holds, and it takes a new or empty folder.
// Nothing in the vault changes, so there is nothing to undo. A bundle comes
// back in through the Import view.

import { useEffect, useState } from "react";

import { glideDetails } from "../../../lib/fold-glide";
import { inTauri } from "../../../lib/api";
import type { BundleExported, BundlePlan } from "../../../lib/vault/bundle-types";
import { Button } from "../../../ui/Button";
import { FolderPicker } from "../../vaults/FolderPicker";
import { useWorkspace } from "../../workspace/store";
import { NOT_INCLUDED, bundleName, joinPath, megabytes, planWords, withUnlinked } from "./plan-words";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface Bundle {
  plan: BundlePlan | null;
  title: string;
  problem: string | null;
  dest: string;
  setDest(dest: string): void;
  /** Takes the files along that no page links to. */
  unlinked: boolean;
  setUnlinked(on: boolean): void;
  busy: boolean;
  done: BundleExported | null;
  write(): Promise<void>;
}

/** The bundle of `project` (its folder), planned while the choice is on; `title` names it until the plan does. */
export function useBundle(project: string | null, title: string): Bundle {
  const [plan, setPlan] = useState<BundlePlan | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dest, setDest] = useState("");
  const [unlinked, setUnlinked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<BundleExported | null>(null);

  // What would go in, worked out without writing anything.
  useEffect(() => {
    setPlan(null);
    setProblem(null);
    setDone(null);
    setUnlinked(true);
    const client = useWorkspace.getState().client;
    if (!project || !client) return;
    let live = true;
    client.planExport(project).then(
      (found) => live && setPlan(found),
      (err: unknown) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, [project]);

  const write = async () => {
    const client = useWorkspace.getState().client;
    if (!client || !project) return;
    setBusy(true);
    setProblem(null);
    try {
      setDone(await client.exportProject(project, dest.trim(), unlinked));
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  };

  return { plan, title: plan?.project.title ?? title, problem, dest, setDest, unlinked, setUnlinked, busy, done, write };
}

/** What the folder will hold, in words. */
export function BundleContents({ bundle }: { bundle: Bundle }) {
  const { plan, title } = bundle;
  const words = plan && planWords(bundle.unlinked ? withUnlinked(plan) : plan);
  return (
    <section aria-label="What will go in" className="kasten-export-contents">
      <p className="text-muted">A copy of the project as a folder you can keep, share or import into another vault: its pages, whiteboards, decks, pictures, PDFs, tags and the works it cites.</p>
      {words && (
        <>
          <h3>{title}</h3>
          <p>{words.summary}</p>
          {words.outside.length > 0 && (
            <ul>
              {words.outside.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {words.missing && <p className="text-muted">{words.missing}</p>}
          <p className="text-muted">{NOT_INCLUDED}</p>
        </>
      )}
    </section>
  );
}

/** Where the folder goes and what else comes along, then what was written. */
export function BundleChoices({ bundle }: { bundle: Bundle }) {
  const { plan, title, dest, setDest, busy, done, problem } = bundle;
  const [browsing, setBrowsing] = useState(false);
  const loose = plan && planWords(plan).unlinked;
  if (done) {
    return (
      <p role="status" aria-label="Exported">
        Wrote {done.files} {done.files === 1 ? "file" : "files"} ({megabytes(done.bytes)}) to <code className="break-all">{done.dest}</code>. To bring it into a vault, use Import and pick this folder.
      </p>
    );
  }
  return (
    <>
      <label className="block">
        <span className="kasten-export-legend">Destination folder</span>
        <span className="flex gap-2">
          <input
            className="ui-field min-w-0 flex-1"
            aria-label="Destination folder"
            value={dest}
            placeholder={plan ? joinPath(inTauri() ? "~/Documents" : "/Documents", bundleName(title)) : "A new folder, outside the vault"}
            spellCheck={false}
            autoComplete="off"
            disabled={busy}
            onChange={(event) => setDest(event.target.value)}
          />
          {inTauri() && (
            <Button disabled={busy} onClick={() => setBrowsing(true)}>
              Browse…
            </Button>
          )}
        </span>
        <small className="mt-1 block text-12 text-muted">A new folder, or an empty one, outside the vault. Nothing in the vault changes.</small>
      </label>
      {loose && (
        <div>
          <label className="kasten-export-tick">
            <input type="checkbox" checked={bundle.unlinked} disabled={busy} onChange={(event) => bundle.setUnlinked(event.target.checked)} />
            {loose.label}
          </label>
          <details className="ml-6 text-12 text-muted">
            <summary onClick={glideDetails}>Which files</summary>
            <ul className="max-h-32 overflow-y-auto">
              {loose.names.map((name) => (
                <li key={name} className="break-all">
                  {name}
                </li>
              ))}
            </ul>
          </details>
          {!bundle.unlinked && <p className="ml-6 text-12 text-muted">They are left out, and the folder says so.</p>}
        </div>
      )}
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
      {browsing && (
        <FolderPicker
          title="Where the bundle's folder goes"
          pickLabel="Put it here"
          onPick={(parent) => {
            setBrowsing(false);
            setDest(joinPath(parent, bundleName(title)));
          }}
          onClose={() => setBrowsing(false)}
        />
      )}
    </>
  );
}
