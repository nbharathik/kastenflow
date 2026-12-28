import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { momentOf, readableDate, relativeTime } from "../../../lib/dates";
import type { Backlink, NoteMeta, VaultClient } from "../../../lib/vault/types";
import { localStamp } from "../../templates/template-vars";
import { Disclosure } from "../../../ui/Disclosure";
import { DayActivity } from "../../journal/DayActivity";
import { dayOfNote } from "../../journal/feed";
import { linksOut } from "../../panel/links/links-out";
import { iconOf, readable, titleOf } from "../names";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { openMenuHandlers } from "../../../shell/open-menu";
import { useLiveMeta } from "../note-stats";
import { howFromPage } from "../open-how";
import { useWorkspace } from "../store";
import { childrenOf } from "../tree";
import { canHoldPages, NewSubPage } from "./NewSubPage";
import { SubPageLinks } from "./SubPageLinks";
import type { BodyStore } from "./use-page-editor";

/** Whether one of the toggles there used to be was left open. */
const leftOpen = (): boolean => {
  try {
    return ["page.backlinks", "page.details"].some((id) => localStorage.getItem(`kasten.disclosure.${id}`) === "1");
  } catch {
    return false;
  }
};

/** Below the page: the sub-pages its text does not name and a row that makes one, what else happened
 * that day (on a journal day, with how much of it at a glance), and one quiet
 * line that unfolds the pages that link to it and the page's details. */
export function PageFooter({ note, client, body }: { note: NoteMeta; client: VaultClient; body?: BodyStore }) {
  // The footer reads the list itself, so a save elsewhere draws the footer and not the whole page around it.
  const notes = useWorkspace((s) => s.notes);
  const children = useUnnamed(note.kind === "journal" ? NONE : childrenOf(notes, note), note, notes, body);
  const [backlinks, setBacklinks] = useState<Backlink[]>([]);
  // Saving this page cannot change what links to it; other notes can.
  const others = useOthers(notes, note.path);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      client.backlinks(note.path).then(
        (found) => !cancelled && setBacklinks(found.filter((b) => b.path !== note.path)),
        () => {},
      );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, note.title, note.path, others]);

  const links = backlinks.length;
  return (
    <footer className="kasten-page-footer" aria-label="About this page">
      {(children.length > 0 || canHoldPages(note)) && (
        <section className="kasten-footer-subpages" aria-label={children.length > 0 ? "Sub-pages" : undefined}>
          {children.length > 0 && <SubPageLinks pages={children}>{(child) => <FooterLink note={child} from={note.path} />}</SubPageLinks>}
          {canHoldPages(note) && <NewSubPage under={note} />}
        </section>
      )}
      {note.kind === "journal" && <DayActivity day={dayOfNote(note) ?? note.title} project={note.project} />}
      <Disclosure id="page.about" defaultOpen={leftOpen()} title={links > 0 ? `${links} ${links === 1 ? "link" : "links"}, details` : "Details"}>
        {links > 0 && (
          <section aria-label="Pages that link here">
            <h3 className="kasten-footer-head">Pages that link here</h3>
            {backlinks.map((link) => (
              <FooterLink key={link.path} note={{ path: link.path, title: link.title, icon: link.icon, kind: "page" }} from={note.path} detail={readable(link.snippet, true)} />
            ))}
          </section>
        )}
        <Details note={note} />
      </Disclosure>
    </footer>
  );
}

const NONE: NoteMeta[] = [];
/** The text is looked at again this long after the last key. */
const SETTLE_MS = 500;

/** The sub-pages that the page's own text does not link to: the others are in it already. */
function useUnnamed(children: NoteMeta[], note: NoteMeta, notes: readonly NoteMeta[], body?: BodyStore): NoteMeta[] {
  const [text, setText] = useState(() => body?.get() ?? "");
  const any = children.length > 0;
  useEffect(() => {
    if (!body || !any) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setText(body.get());
    const stop = body.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setText(body.get()), SETTLE_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [body, any]);
  const named = useMemo(() => new Set(any ? linksOut(text, notes, note).flatMap((l) => (l.kind === "page" ? [l.note.path] : [])) : []), [any, text, notes, note]);
  return children.filter((child) => !named.has(child.path));
}

type Linked = Pick<NoteMeta, "path" | "title" | "icon" | "kind">;

/** A sub-page or backlink: a plain click follows the page's `opens` key or
 * Settings, a click with a key what the key says; right-click shows the
 * Open menu and the middle button opens a tab. */
function FooterLink({ note, from, detail }: { note: Linked; from: string; detail?: string }) {
  const openPath = useWorkspace((s) => s.openPath);
  return (
    <button type="button" className="kasten-footer-link" onClick={(e: MouseEvent) => openPath(note.path, howFromPage(e, from, note.path))} {...openMenuHandlers(note.path)}>
      <span className="kasten-footer-link-title">
        <IconOrEmoji icon={iconOf(note)} /> {titleOf(note)}
      </span>
      {detail && <span className="kasten-footer-link-detail">{detail}</span>}
    </button>
  );
}

const KINDS: Record<string, string> = { page: "Page", card: "Card", journal: "Journal day", project: "Project", highlight: "Highlight", chat: "Chat" };

/** When the page was made and last changed, how long it is and where its file lives. */
function Details({ note: listed }: { note: NoteMeta }) {
  const note = useLiveMeta(listed);
  const made = momentOf(note.created);
  const changed = momentOf(note.updated);
  const rows: [string, string][] = [
    ["Type", KINDS[note.kind] ?? note.kind],
    ...(made === null ? [] : ([["Created", when(note.created!, made)]] as [string, string][])),
    ["Edited", changed === null ? when(localStamp(new Date(note.modified)), note.modified) : when(note.updated!, changed)],
    ["Words", note.words.toLocaleString()],
    ["File", note.path],
  ];
  return (
    <dl className="kasten-page-details">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd title={label === "File" ? value : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The day and time it was where the stamp was written, and how long ago. */
const when = (stamp: string, millis: number) => `${readableDate(stamp)}, ${relativeTime(millis)}`;

/** A value that changes when any note but `path` changes. */
function useOthers(notes: NoteMeta[], path: string): NoteMeta[] {
  const last = useRef(notes);
  const prev = last.current;
  if (prev !== notes && !onlyChanged(prev, notes, path)) last.current = notes;
  return last.current;
}

function onlyChanged(prev: NoteMeta[], next: NoteMeta[], path: string): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < next.length; i++) if (prev[i] !== next[i] && next[i]!.path !== path) return false;
  return true;
}
