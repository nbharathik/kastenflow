// Two versions of one page, compared, and which of them to keep. The other
// goes to the trash, and Undo takes the choice back.

import { useEffect, useId, useMemo, useState } from "react";

import type { SecondCopy } from "../../lib/vault/health-types";
import { isPagePath } from "../../lib/vault/note-name";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Wait } from "../../ui/Wait";
import { noteDiff } from "../review/change-words";
import { DiffStats, DiffView } from "../review/DiffView";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What can take the place of its original: a diagram is only opened and looked at. */
const canTakeThePlace = (path: string) => isPagePath(path) || path.endsWith(".canvas") || path.endsWith(".deck");

interface Texts {
  original: string;
  copy: string;
}

export function KeepOne({ copy, onClose }: { copy: SecondCopy; onClose(): void }) {
  const title = useId();
  const client = useWorkspace((s) => s.client);
  const { original } = copy;
  const pages = original !== null && isPagePath(original);
  const [texts, setTexts] = useState<Texts | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!client || !pages || original === null) return;
    let live = true;
    Promise.all([client.read(original), client.read(copy.path)]).then(
      ([one, other]) => live && setTexts({ original: one.text, copy: other.text }),
      (err: unknown) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, [client, copy.path, original, pages]);

  const keep = async (which: "original" | "copy") => {
    if (!client || original === null) return;
    setBusy(true);
    setProblem(null);
    try {
      if (which === "original") {
        if (!(await useWorkspace.getState().trash(copy.path))) throw new Error("The copy could not be moved to the trash.");
      } else {
        const commit = await client.keepCopy(copy.path, original);
        await reloadLists();
        useWorkspace.getState().toast(`Kept the copy. The other version of “${original}” is in the trash`, undoCommitted(commit, { said: "Both versions are back" }));
      }
      onClose();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  const look = (path: string) => {
    onClose();
    useWorkspace.getState().openPath(path, "tab");
  };

  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog w-[min(100%,820px)]">
      <h2 id={title} className="ui-dialog-title">
        Which version do you want to keep?
      </h2>
      <div className="ui-dialog-body">
        <p>
          {copy.by} left a second version of <span className="break-all text-ink">{original}</span>. The one you do not keep goes to the trash.
        </p>
        {pages && texts && <Compared path={original} texts={texts} />}
        {pages && !texts && !problem && <Wait label="Reading both versions" />}
        {!pages && <p>Open each of them to see how they differ.</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" tone="quiet" icon="expand" onClick={() => original !== null && look(original)}>
            Open the original
          </Button>
          <Button size="sm" tone="quiet" icon="expand" onClick={() => look(copy.path)}>
            Open the copy
          </Button>
        </div>
        {problem && (
          <p role="alert" className="text-danger">
            {problem}
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot flex-wrap">
        <Button tone="quiet" onClick={onClose}>
          Cancel
        </Button>
        {canTakeThePlace(copy.path) && (
          <Button disabled={busy} onClick={() => void keep("copy")}>
            Keep the copy
          </Button>
        )}
        <Button tone="primary" disabled={busy} onClick={() => void keep("original")}>
          Keep the original
        </Button>
      </footer>
    </Modal>
  );
}

function Compared({ path, texts }: { path: string; texts: Texts }) {
  const { lines, details } = useMemo(() => noteDiff(path, texts.original, texts.copy), [path, texts]);
  const differs = lines.some((line) => line.kind !== "same");
  if (!differs) return <p className="text-ink">{details.length === 0 ? "Both say the same." : `The text is the same. Different: ${details.join(", ")}.`}</p>;
  return (
    <div className="overflow-hidden rounded-md border border-line bg-canvas text-ink">
      <p className="flex items-center gap-2 border-b border-line bg-panel px-3 py-1 text-12">
        <span className="flex-1">What the copy has in place of the original</span>
        <DiffStats lines={lines} />
      </p>
      <div className="max-h-[45vh] overflow-auto">
        <DiffView lines={lines} mode="unified" context={2} limit={300} label="How the copy differs from the original" />
      </div>
    </div>
  );
}
