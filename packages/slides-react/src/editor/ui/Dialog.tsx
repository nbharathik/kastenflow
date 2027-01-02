import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from "react";

import { editorOf, focusedNow, giveFocusBack, lastEditorRoot } from "../focus/home.ts";
import { isSelectAllKey, isTextField, selectRegionText } from "../select-all/dom.ts";
import { holdCover } from "./covers.ts";
import { useLeaving } from "./useLeaving.ts";
import "./dialog.css";

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Buttons along the bottom edge. */
  footer?: ReactNode;
  width?: number;
  /** The dialog stands at the right edge, so that the slide stays in view beside it. */
  side?: boolean;
  /** The scrim lets go of the page behind it for a while: what the dialog is previewing shows undimmed. */
  clear?: boolean;
  /** A press beside the dialog does not close it: something is filled in there that would be gone. */
  firm?: boolean;
  /** The dialog is out of sight for a while, with all it holds: the host has the window. */
  away?: boolean;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** A modal window over the editor. Focus stays inside it, Escape closes it, and focus returns where it was. */
export function Dialog({ title, onClose, children, footer, width = 420, side = false, clear = false, firm = false, away = false }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const before = useRef<ReturnType<typeof focusedNow> | undefined>(undefined);
  const scrim = useRef<HTMLDivElement>(null);

  // It fades out as it came, while the editor already has the keys.
  useLeaving(scrim);

  useEffect(() => {
    // What had the focus, and the editor the dialog is in: the opener may be gone when the dialog closes (a menu row, a button that
    // went with the menu), and then the keys must go back to the editor and not to the page.
    // Looked for once: mounted a second time (a development build does), the focus is in the dialog itself.
    if (before.current === undefined) before.current = focusedNow();
    const from = before.current;
    const editor = editorOf(box.current) ?? lastEditorRoot();
    const find = (what: string) => box.current?.querySelector<HTMLElement>(what);
    const first = find("[data-autofocus]") ?? find("input, textarea, select") ?? find(FOCUSABLE);
    first?.focus();
    // Nothing that could take the focus yet (a button still disabled, a dialog of words only): the dialog holds it, so that Escape
    // and Ctrl+A reach it, and a press on its text leaves the focus here instead of dropping it on the page.
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    // A web view the host draws natively would cover the dialog: it steps aside while this is open.
    const release = holdCover();
    return () => {
      release();
      giveFocusBack(from, editor);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    } else if (isSelectAllKey(event.nativeEvent) && !isTextField(event.target as Element) && box.current) {
      // Select all in a dialog is the dialog's words, not the page behind it. A field of the dialog selects its own text.
      event.preventDefault();
      selectRegionText(box.current);
    } else if (event.key === "Tab") {
      const all = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const first = all[0];
      const last = all[all.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div ref={scrim} className={`ks-scrim${side ? " is-side" : ""}${clear ? " is-clear" : ""}${away ? " is-away" : ""}`} onMouseDown={(event) => !firm && event.target === event.currentTarget && onClose()}>
      <div ref={box} className="ks-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={{ width }} onKeyDown={onKeyDown}>
        <h2 id={titleId} className="ks-dialog-title">
          {title}
        </h2>
        <div className="ks-dialog-body">{children}</div>
        {footer ? <div className="ks-dialog-foot">{footer}</div> : null}
      </div>
    </div>
  );
}
