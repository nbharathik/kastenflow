// A field for a comment's words: a new one, an answer or a correction.
// Ctrl+Enter sends it. What is written stays when the card closes before it is sent.

import { useEffect, useRef, useState } from "react";

import { Button } from "../../../ui/Button";
import { draftOf, keepDraft } from "./comment-drafts";

interface Props {
  /** The name words begun here are kept under (comment-drafts.ts). */
  draft: string;
  label: string;
  placeholder?: string;
  /** The button that sends it. */
  send: string;
  /** What is there to begin with. */
  initial?: string;
  /** Whether the field takes the focus as it opens. */
  focus?: boolean;
  /** False when it was refused: the words stay. */
  onSend(words: string): Promise<boolean>;
  onCancel?: () => void;
}

export function WordsField({ draft, label, placeholder, send, initial = "", focus = false, onSend, onCancel }: Props) {
  const [words, setWords] = useState(() => draftOf(draft) ?? initial);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const first = useRef(focus);
  useEffect(() => {
    const box = field.current;
    if (!first.current || !box) return;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }, []);
  const write = (next: string) => {
    setWords(next);
    keepDraft(draft, next === initial ? null : next);
  };
  const submit = async () => {
    if (!words.trim() || busy) return;
    setBusy(true);
    const sent = await onSend(words);
    setBusy(false);
    if (sent) write("");
  };
  return (
    <form
      className="kasten-words-field"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <textarea
        ref={field}
        rows={1}
        value={words}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void submit();
        }}
      />
      {(words.trim() || onCancel) && (
        <div className="kasten-words-actions">
          {onCancel && (
            <Button size="sm" tone="quiet" onClick={() => (write(initial), onCancel())}>
              Cancel
            </Button>
          )}
          <Button size="sm" tone="primary" type="submit" disabled={!words.trim() || busy}>
            {send}
          </Button>
        </div>
      )}
    </form>
  );
}
