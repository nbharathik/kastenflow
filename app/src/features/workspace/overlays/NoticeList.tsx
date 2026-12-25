// The last notices, to read again: a small button in the status bar, once
// there is one, and the list it opens (also "Show the last notices" in the
// palette). The latest is on top; an Undo that still fits is offered here too.

import "./overlays.css";

import { useRef, type RefObject } from "react";

import { Popup } from "../../pages/page/Popup";
import { Icon } from "../../../ui/Icon";
import { showNotices, useNoticeLog } from "../notices";
import { undoStep, useUndo } from "../undo";

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function NoticesButton() {
  const { list, missed, open } = useNoticeLog();
  const button = useRef<HTMLButtonElement>(null);
  if (list.length === 0 && !open) return null;
  const label = missed ? "Notices: something went wrong" : "Notices";
  return (
    <span className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={missed ? label : "The last notices"}
        onClick={() => showNotices(!open)}
        className="relative grid size-5 place-items-center rounded hover:bg-hover hover:text-ink"
      >
        <Icon name="info" className="size-3.5" />
        {missed && <span aria-hidden="true" className="absolute right-0 top-0 size-1.5 rounded-full bg-danger" />}
      </button>
      {open && <NoticesList anchor={button} />}
    </span>
  );
}

/** The list, above the button that opened it or, without one, where it is put. */
export function NoticesList({ anchor }: { anchor?: RefObject<HTMLElement | null> }) {
  return (
    <Popup label="Notices" anchor={anchor} firstFocused={false} onClose={() => showNotices(false)} className="kasten-notices">
      <NoticeRows />
    </Popup>
  );
}

function NoticeRows() {
  const list = useNoticeLog((s) => s.list);
  const done = useUndo((s) => s.done);
  if (list.length === 0) return <p className="kasten-notices-empty">Nothing yet. What the window says shows here again.</p>;
  return (
    <ul>
      {[...list].reverse().map((notice) => (
        <li key={notice.id} className={notice.failed ? "is-failed" : undefined}>
          <time dateTime={notice.at ? new Date(notice.at).toISOString() : undefined}>{notice.at ? clock(notice.at) : ""}</time>
          <div>
            {notice.failed && <span className="sr-only">Went wrong: </span>}
            {notice.text}
            {notice.details && <pre className="kasten-toast-details">{notice.details}</pre>}
          </div>
          {done.some((step) => step.id === notice.step) && (
            <button
              type="button"
              className="kasten-toast-action"
              onClick={() => {
                showNotices(false);
                void undoStep(notice.step!);
              }}
            >
              Undo
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
