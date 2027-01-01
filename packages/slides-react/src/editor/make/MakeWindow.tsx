import { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

import { LiveFields } from "../panels/format/live.ts";
import { PlainSections } from "../panels/format/PanelSection.tsx";
import { isTextField } from "../select-all/dom.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import "./make.css";

interface Props {
  title: string;
  /** The choices along the top: kinds of chart, looks of a table. */
  choices?: ReactNode;
  preview: ReactNode;
  /** What is filled in, beside the preview. */
  children: ReactNode;
  onInsert(): void;
  /** What the button says: "Insert" unless something that is there already is changed. */
  label?: string;
  /** There is nothing that could be put on the slide yet. */
  blocked?: boolean;
  /** Something of the host's has the window for a moment (its list of pages), and this one steps aside. */
  away?: boolean;
  onClose(): void;
}

/** A choice, where Enter is the window's "Insert" as in any dialog: in a field it is the field's own. */
const isChoice = (target: EventTarget): boolean => target instanceof Element && target.matches('input[type="radio"], [data-choice]');

/**
 * The window something new is made in: its kinds along the top, how it will look at the left, and what goes in it at the right. The slide
 * stays as it is until "Insert". Fields are read as they are typed in, so the preview follows; Escape leaves a field or a cell first.
 */
export function MakeWindow({ title, choices, preview, children, onInsert, label = "Insert", blocked = false, away = false, onClose }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);

  // What has no first choice opens with its first field, and the example in that is selected, to be typed or pasted over.
  useEffect(() => {
    if (root.current?.querySelector("[data-autofocus]")) return;
    const marked = root.current?.querySelector<HTMLElement>("[data-primary]");
    const field = marked?.matches("input, textarea") ? marked : marked?.querySelector<HTMLElement>("input, textarea");
    field?.focus();
    if (field && isTextField(field)) field.select();
  }, []);

  const insert = (): void => {
    // A field that is read only when it is left is left now.
    const open = document.activeElement;
    if (open instanceof HTMLElement && root.current?.contains(open)) open.blur();
    onInsert();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey || isChoice(event.target))) {
      event.preventDefault();
      if (!blocked) insert();
    } else if (event.key === "Escape" && (event.defaultPrevented || isTextField(event.target as Element))) {
      event.stopPropagation();
      if (!event.defaultPrevented) root.current?.focus({ preventScroll: true });
    }
  };

  return (
    <Dialog
      title={title}
      width={980}
      firm
      away={away}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary disabled={blocked} onClick={insert}>
            {label}
          </TextButton>
        </>
      }
    >
      <div ref={root} className="ks-mk" tabIndex={-1} onKeyDown={onKeyDown}>
        {choices}
        <div className="ks-mk-body">
          {preview}
          <div className="ks-mk-panel ks-sp">
            <PlainSections value={true}>
              <LiveFields value={true}>{children}</LiveFields>
            </PlainSections>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** A part of what is filled in, under its name, with what else can be done with it beside that. */
export function Part({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <section className="ks-mk-section" aria-label={title}>
      <div className="ks-mk-head">
        <h3>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
