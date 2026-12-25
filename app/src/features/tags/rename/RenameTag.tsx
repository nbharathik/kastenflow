// The dialog for a tag's new name. It says what follows the name, counted by
// the core as it would change it, while the name is typed; a name another tag
// has makes the two one, and the button says so.

import { useEffect, useId, useMemo, useState } from "react";

import type { TagRename } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { useWorkspace } from "../../workspace/store";
import { tagCounts } from "../../workspace/tree";
import { vaultTags } from "../model";
import { useTags } from "../store";
import { renameTag } from "./rename-tag";
import { useRenameRequest } from "./request";
import { planLines } from "./words";

/** How long typing rests before the vault is asked. */
const ASK_MS = 180;

export default function RenameTag() {
  const id = useId();
  const asked = useRenameRequest((s) => s.request?.tag ?? null);
  const close = useRenameRequest((s) => s.close);
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas);
  const [tag, setTag] = useState(asked ?? "");
  const [name, setName] = useState(asked ?? "");
  const [plan, setPlan] = useState<TagRename | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tags = useMemo(() => vaultTags(tagCounts(notes), schemas ?? []).map((t) => t.tag), [notes, schemas]);
  const to = name.trim().replace(/^#+/, "").trim();
  const same = to === tag;

  useEffect(() => {
    void useTags.getState().load();
  }, []);

  useEffect(() => {
    const { client } = useWorkspace.getState();
    setPlan(null);
    setProblem(null);
    if (!client || !tag || !to || same) return;
    let live = true;
    const timer = setTimeout(() => {
      client.planTagRename(tag, to).then(
        (found) => live && setPlan(found),
        (err: unknown) => live && setProblem(err instanceof Error ? err.message : String(err)),
      );
    }, ASK_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tag, to, same]);

  const rename = async () => {
    if (!plan || busy) return;
    setBusy(true);
    if (await renameTag(tag, to)) close();
    else setBusy(false);
  };

  return (
    <Modal labelledBy={`${id}-title`} onClose={close} className="ui-dialog w-[min(100%,440px)]">
      <h2 id={`${id}-title`} className="ui-dialog-title">
        {asked ? `Rename #${tag}` : "Rename or merge a tag"}
      </h2>
      <form
        className="ui-dialog-body space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
      >
        {!asked && (
          <label className="block text-13 font-medium">
            Tag
            <select
              autoFocus
              className="ui-field mt-1 block w-full"
              value={tag}
              onChange={(event) => {
                setTag(event.target.value);
                setName(event.target.value);
              }}
            >
              <option value="">Choose a tag</option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-13 font-medium">
          New name
          <input autoFocus={asked !== null} list={`${id}-tags`} className="ui-field mt-1 w-full" value={name} disabled={!tag} aria-invalid={problem !== null} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
          <datalist id={`${id}-tags`}>
            {tags.filter((t) => t !== tag).map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <span className="mt-1 block text-12 font-normal text-muted">The name of another tag makes the two one.</span>
        </label>
        <div role="status" className="text-13">
          {problem && <p className="text-danger">{problem}</p>}
          {plan && (
            <ul className="kasten-tag-plan">
              {planLines(plan).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </form>
      <footer className="ui-dialog-foot">
        <Button onClick={close}>Cancel</Button>
        <Button tone="primary" disabled={!plan || busy} onClick={() => void rename()}>
          {busy ? "Changing…" : plan?.merging ? `Merge into #${plan.to}` : "Rename everywhere"}
        </Button>
      </footer>
    </Modal>
  );
}
