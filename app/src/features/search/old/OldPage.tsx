// A page that is gone, as it was when it still had the text found: to read
// before it is brought back.

import { useEffect, useState } from "react";

import type { OldText } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { ReadableText } from "../../panel/history/ReadableText";
import { useWorkspace } from "../../workspace/store";
import { removedWords } from "./words";

export function OldPage({ hit, onRestore, onClose }: { hit: OldText; onRestore(): void; onClose(): void }) {
  const client = useWorkspace((s) => s.client);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // The version may be from before the page had this name: the text found is shown then.
    const show = (found: string | null | undefined) => live && setText(found == null ? hit.text : splitFrontmatter(found).body);
    client?.version(hit.before, hit.path).then(show, () => show(null));
    return () => {
      live = false;
    };
  }, [client, hit]);
  return (
    <Modal label={hit.title} onClose={onClose} className="ui-dialog w-[min(100%,640px)]">
      <h2 className="ui-dialog-title">{hit.title}</h2>
      <p className="text-12 text-muted">{removedWords(hit)}. The page is not in the vault any more.</p>
      <div className="ui-dialog-body h-[50vh] overflow-y-auto" tabIndex={0} role="region" aria-label="The page as it was">
        {text !== null && <ReadableText markdown={text} />}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={onClose}>Close</Button>
        <Button tone="primary" autoFocus onClick={onRestore}>
          Restore page
        </Button>
      </footer>
    </Modal>
  );
}
