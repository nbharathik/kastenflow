import { type ChangeEvent, type ReactNode, useRef, useState } from "react";

import { useWorkspace } from "../workspace/store";
import { importDeck, summary } from "./import-deck";
import { useDecks } from "./store";

interface ImportOptions {
  /** Where the deck goes: a project's folder, or null for none. */
  project: string | null;
  /** What to call it; the file's name when empty. */
  title?: string;
  /** Hears why it did not work, in place of a notice. */
  onFailed?(message: string): void;
}

/** Bringing in a `.pptx`: `choose` asks for the file, and the deck made of it opens. Put `field` somewhere in what is drawn: it is out of sight. */
export function useImport({ project, title, onFailed }: ImportOptions): { busy: boolean; choose(): void; field: ReactNode } {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const client = useWorkspace.getState().client;
    if (!file || !client || busy) return;
    setBusy(true);
    try {
      const done = await importDeck(client, file, project, title);
      await useDecks.getState().load();
      useDecks.setState({ creating: false, draftProject: null });
      useWorkspace.getState().openPath(done.path);
      useWorkspace.getState().toast(summary(done));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      (onFailed ?? ((text: string) => useWorkspace.getState().toast(text, "failed")))(message);
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    choose: () => input.current?.click(),
    field: <input ref={input} type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" aria-label="PowerPoint file" hidden onChange={(event) => void read(event)} />,
  };
}

/** "Import PowerPoint…" as a button. */
export function ImportButton({ className, children, ...options }: ImportOptions & { className?: string; children: ReactNode }) {
  const { busy, choose, field } = useImport(options);
  return (
    <>
      <button type="button" disabled={busy} onClick={choose} className={className}>
        {busy ? "Importing…" : children}
      </button>
      {field}
    </>
  );
}
