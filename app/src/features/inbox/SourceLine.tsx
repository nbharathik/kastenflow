// Under an item's title: how it was caught and when, as it was written then
// (sorting changes neither). What was kept from a web page names the site and
// links to it. A `source` or `via` property says when it came another way:
// "from your phone".

import { openUrl } from "../../lib/api";
import { CLOCK_STYLE, dayFrom, dayOf, momentOf, nearDay, soonDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { caughtDay } from "../workspace/capture";
import { isFromPhone } from "./from-phone";
import { deferredUntil, readingOf } from "./queue";

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** The address's host, for a line that has no site name. */
function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The day a card was caught: its `captured` property, else the day it was made. */
export function capturedDay(note: Pick<NoteMeta, "props" | "created">): string | null {
  return dayOf(note.props.captured) ?? dayOf(note.created);
}

const CLOCK = new Intl.DateTimeFormat(undefined, CLOCK_STYLE);

/** "09:12", when a card was caught. */
export const clockOf = (note: Pick<NoteMeta, "created" | "modified">): string => CLOCK.format(momentOf(note.created) ?? note.modified);

/** How it came, where it says so in a word or two of its own. */
function wayOf(note: Pick<NoteMeta, "props">): string | null {
  const way = text(note.props.via) ?? text(note.props.source);
  // A `source` is often an address or a reference: those are no way.
  if (!way || way.length > 24 || /[/[\]:]/.test(way)) return null;
  return /^(?:phone|browser|chat|web|mail|share sheet)$/i.test(way) ? `from the ${way.toLowerCase()}` : `from ${way}`;
}

export function SourceLine({ card }: { card: NoteMeta }) {
  const url = text(card.props.url);
  // Only a web address is a link: a note edited by hand may say anything.
  const web = url !== null && /^https?:\/\//i.test(url) ? url : null;
  const site = text(card.props.site) ?? (web ? hostOf(web) : null);
  const today = dayFrom(0);
  const near = nearDay(capturedDay(card) ?? caughtDay(card), today);
  // A month keeps its capital; "today" stands inside a sentence here.
  const day = /\d/.test(near) ? near : near.toLowerCase();
  const until = deferredUntil(card);
  const way = wayOf(card) ?? (isFromPhone(card) ? "from your phone" : null);
  const reading = readingOf(card);
  return (
    <p className="inbox-source">
      {site ? "Saved from " : card.kind === "page" ? "Page" : "Quick note"}
      {site &&
        (web ? (
          <button type="button" title={web} aria-label={`Open the page at ${site}`} onClick={() => void openUrl(web)}>
            {site}
          </button>
        ) : (
          site
        ))}
      {way && ` ${way}`}
      {`, ${day}, ${clockOf(card)}`}
      {reading && ` · ${reading}`}
      {until !== null && until > today && ` · Back on ${soonDay(until, today)}`}
    </p>
  );
}
