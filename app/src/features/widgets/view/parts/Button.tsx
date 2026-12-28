import "../../../pages/page/popups.css";
import "./live.css";

import { memo, useRef, useState, type RefObject } from "react";

import { Button } from "../../../../ui/Button";
import { ConfirmDialog } from "../../../../ui/ConfirmDialog";
import { Popup } from "../../../pages/page/Popup";
import { useWorkspace } from "../../../workspace/store";
import { planned, tells, type Deed } from "../../data/deeds";
import { doDeed, once } from "../../data/press";
import { useWidget, type PartProps } from "../host";

const ASKS: Partial<Record<Deed["kind"], string>> = { "add task": "To-do", "new page": "Title of the page", "journal line": "Line" };

/** One click that does one thing. In the chat it says first what it would write, and where. */
export const ButtonPart = memo(function ButtonPart({ part }: PartProps) {
  const { host, valueOf } = useWidget();
  const notes = useWorkspace((s) => s.notes);
  const anchor = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState<Deed | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = planned(part, host, valueOf, notes);
  const deed = "deed" in plan ? plan.deed : null;

  const run = (what: Deed) => {
    // The same button in two panes is one button.
    const key = JSON.stringify([host.place, host.pagePath, part.path, part.title, what.kind]);
    void once(key, async () => {
      setBusy(true);
      try {
        await doDeed(what, () => host.source());
      } finally {
        setBusy(false);
      }
    });
  };
  /** The words are known: done at once in a page, asked about in the chat. */
  const go = (what: Deed) => (host.place === "chat" ? setSure(what) : run(what));

  return (
    <div className="kasten-w-button">
      <Button
        ref={anchor}
        aria-disabled={deed === null || undefined}
        aria-busy={busy || undefined}
        aria-haspopup={deed?.asks || host.place === "chat" ? "dialog" : undefined}
        title={deed ? tells(deed) : (plan as { why: string }).why}
        // The words on it are the page's own: this says what it really does.
        data-tip=""
        onClick={() => {
          if (!deed) return;
          if (deed.asks) setAsking((open) => !open);
          else go(deed);
        }}
      >
        <span className="kasten-w-button-words">{part.title || "Button"}</span>
      </Button>
      {asking && deed && (
        <Ask
          deed={deed}
          anchor={anchor}
          onClose={() => setAsking(false)}
          onDone={(words) => {
            setAsking(false);
            go({ ...deed, words });
          }}
        />
      )}
      {sure && (
        <ConfirmDialog
          title={part.title || "Do this?"}
          confirm={sure.kind === "tick list" ? "Tick them" : sure.kind === "untick list" ? "Untick them" : sure.kind === "new page" ? "Make the page" : "Add it"}
          onClose={() => setSure(null)}
          onConfirm={() => {
            setSure(null);
            run(sure);
          }}
        >
          <p>This button {tells(sure).replace(/^./, (first) => first.toLowerCase())}.</p>
        </ConfirmDialog>
      )}
    </div>
  );
});

function Ask({ deed, anchor, onClose, onDone }: { deed: Deed; anchor: RefObject<HTMLButtonElement | null>; onClose(): void; onDone(words: string): void }) {
  const [text, setText] = useState(deed.words);
  const label = ASKS[deed.kind] ?? "Words";
  const words = text.replace(/\s+/g, " ").trim();
  return (
    <Popup label={label} anchor={anchor} onClose={onClose} className="kasten-w-ask">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (words) onDone(words);
        }}
      >
        <input className="ui-field" aria-label={label} placeholder={label} value={text} onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" size="lg" tone="primary" disabled={!words}>
          {deed.kind === "new page" ? "Make" : "Add"}
        </Button>
      </form>
    </Popup>
  );
}
