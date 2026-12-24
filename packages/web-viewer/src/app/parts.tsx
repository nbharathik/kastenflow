// The small parts every screen is made of.

import { createElement, useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";

import { isDay } from "../core/dates";
import type { NoteInfo } from "../core/note";
import { dayName } from "../core/vault";
import { useApp, useToday } from "./context";
import { ICONS, type IconName } from "./icons";
import { toHash, type Route } from "./routes";

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`icon ${className}`}>
      {ICONS[name].map(([tag, attributes], i) => createElement(tag, { key: i, ...attributes }))}
    </svg>
  );
}

const KIND_ICONS: Record<string, IconName> = { project: "project", journal: "journal", card: "card", chat: "chat" };

/** A note's own icon: an emoji, or one of the app's line icons ("icon:page"). */
export function NoteIcon({ note }: { note: Pick<NoteInfo, "icon" | "kind"> }) {
  const name = note.icon.startsWith("icon:") ? note.icon.slice(5) : "";
  if (name && Object.hasOwn(ICONS, name)) return <Icon name={name as IconName} className="soft" />;
  // Anything longer than an emoji is a file or a word the app does not draw either.
  if (note.icon && !name && [...note.icon].length <= 8 && !/[A-Za-z0-9/.]/.test(note.icon)) return <span className="emoji" aria-hidden="true">{note.icon}</span>;
  return <Icon name={KIND_ICONS[note.kind] ?? "page"} className="soft" />;
}

/** A note's title; a journal page is called by its day. */
export function Title({ of }: { of: string }) {
  const today = useToday();
  return isDay(of) ? dayName(of, today, "long") : of;
}

/** A link to another screen. It is a real link, so it can be long-pressed and read out as one. */
export function Go({ to, className, children, label, current }: { to: Route; className?: string; children: ReactNode; label?: string; current?: boolean }) {
  const { nav } = useApp();
  return (
    <a
      href={toHash(to)}
      className={className}
      aria-label={label}
      aria-current={current ? "true" : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        nav.go(to);
      }}
    >
      {children}
    </a>
  );
}

export function Button({ kind = "plain", icon, children, ...rest }: { kind?: "main" | "plain" | "quiet" | "danger"; icon?: IconName } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`button ${kind}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const at = options.findIndex((o) => o.value === value);
            const next = options[(at + step + options.length) % options.length]!;
            onChange(next.value);
            ((step > 0 ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling) as HTMLElement | null)?.focus();
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <p className="empty-title">{title}</p>
      {children && <div className="empty-text">{children}</div>}
    </div>
  );
}

export function Group({ name, count, late, children }: { name: string; count?: number; late?: boolean; children: ReactNode }) {
  return (
    <section className="group">
      <h2 className={`group-name${late ? " late" : ""}`}>
        {name}
        {count !== undefined && <span className="count">{count}</span>}
      </h2>
      <ul className="rows">{children}</ul>
    </section>
  );
}

/** Says that a capture is not on GitHub yet; nothing for any other note. */
export function Unsent({ path, sending = false }: { path: string; sending?: boolean }) {
  const { session } = useApp();
  const capture = useSyncExternalStore(session.subscribe, () => session.get().waiting.get(path));
  if (!capture) return null;
  return <span className={capture.stuck ? "waiting late" : "waiting"}>{capture.stuck ? "Not sent" : sending ? "Sending" : "Waiting to send"}</span>;
}

/** One line of a list. */
export function Row({ to, icon, title, side, under }: { to: Route; icon?: ReactNode; title: ReactNode; side?: ReactNode; under?: ReactNode }) {
  const { open } = useApp();
  return (
    <li>
      <Go to={to} className="row" current={open === toHash(to)}>
        {icon}
        <span className="row-text">
          <span className="row-title">{title}</span>
          {under && <span className="row-under">{under}</span>}
        </span>
        {side && <span className="row-side">{side}</span>}
      </Go>
    </li>
  );
}

const FIRST = 80;
const STEP = 200;

/** A list of any length: its next rows are drawn as its end comes near. */
export function Long<T>({ items, children }: { items: readonly T[]; children: (item: T) => ReactNode }) {
  const [most, setMost] = useState(FIRST);
  const end = useRef<HTMLLIElement>(null);
  const more = items.length > most;
  useEffect(() => {
    if (!more || !end.current) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setMost((n) => n + STEP), { rootMargin: "1200px" });
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [more, most]);
  return (
    <>
      {items.slice(0, most).map(children)}
      {more && <li ref={end} className="row-end" aria-hidden="true" />}
    </>
  );
}

/** A question that has to be answered before anything goes. */
export function Ask({ title, children, yes, no = "Cancel", danger, onYes, onNo }: { title: string; children: ReactNode; yes: string; no?: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="ask"
      aria-labelledby="ask-title"
      onCancel={(event) => {
        event.preventDefault();
        onNo();
      }}
      onClick={(event) => event.target === box.current && onNo()}
    >
      <div className="ask-box">
        <h2 id="ask-title">{title}</h2>
        <div className="ask-text">{children}</div>
        <div className="ask-buttons">
          <Button onClick={onNo}>{no}</Button>
          <Button kind={danger ? "danger" : "main"} onClick={onYes}>
            {yes}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
