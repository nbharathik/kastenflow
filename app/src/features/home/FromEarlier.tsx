// Home's "From earlier": one page, journal day or highlight a day, so what was
// written is met again. The day's choice is held for each vault in this window
// (what a save elsewhere changes does not touch it) and turns at midnight.

import "./from-earlier.css";

import { useEffect } from "react";
import { create } from "zustand";

import { stampDay } from "../../lib/dates";
import { say } from "../../lib/say";
import { useToday } from "../../lib/use-today";
import type { NoteMeta } from "../../lib/vault/types";
import { openMenuHandlers } from "../../shell/open-menu";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { DashCard } from "../dashboard/DashCard";
import { openOnClick } from "../dashboard/NoteRow";
import { iconOf, startOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { another, chooseFor, current, dayFromNote, keyOf, readEarlier, shownNow, yearsAgo, type Earlier } from "./from-earlier";

const KEY = "kasten.home-earlier";

function load(): Record<string, Earlier> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof all !== "object" || all === null) return {};
    return Object.fromEntries(Object.entries(all).flatMap(([vault, raw]) => (readEarlier(raw) ? [[vault, readEarlier(raw)!]] : [])));
  } catch {
    return {};
  }
}

/** What is held for each vault. */
export const useEarlier = create<{ held: Record<string, Earlier> }>()(() => ({ held: load() }));

function hold(vault: string, earlier: Earlier): void {
  const held = { ...useEarlier.getState().held, [vault]: earlier };
  useEarlier.setState({ held });
  try {
    localStorage.setItem(KEY, JSON.stringify(held));
  } catch {
    // The choice lasts until the window closes.
  }
}

/** "3 years ago today", or the day it is from. */
function when(note: NoteMeta, today: string): string {
  const day = dayFromNote(note);
  const years = day ? yearsAgo(day, today) : null;
  return years ? `${years} year${years === 1 ? "" : "s"} ago today` : stampDay(day ?? note.modified);
}

export function FromEarlier() {
  const today = useToday();
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const recent = useWorkspace((s) => s.recent);
  const held = useEarlier((s) => s.held[vault]);
  const chosen = held?.day === today ? held : null;
  const note = ready && chosen ? current(chosen, notes, recent) : null;
  const key = note ? keyOf(note) : null;

  // Once a day, and again only while there was nothing to choose from.
  const wanting = ready && (!chosen || (chosen.keys.length === 0 && notes.length > 0));
  useEffect(() => {
    if (!wanting) return;
    const next = chooseFor(today, notes, recent, held ?? null);
    if (!chosen || next.keys.length > 0) hold(vault, next);
  }, [wanting, vault, today, notes, recent, held, chosen]);

  // The one shown went to the trash: the next takes its place and keeps it.
  useEffect(() => {
    if (chosen && key && key !== chosen.at) hold(vault, shownNow(chosen, key));
  }, [chosen, key, vault]);

  if (!note || !chosen) return null;
  const other = another(chosen, notes, recent);
  const title = titleOf(note);
  const excerpt = startOf(note).trim();
  const next = () => {
    if (!other) return;
    hold(vault, shownNow(chosen, keyOf(other)));
    say(titleOf(other), { about: "earlier" });
  };
  return (
    <DashCard
      title="From earlier"
      icon="history"
      actions={
        other && (
          <button type="button" className="kasten-dash-action" onClick={next}>
            Another
          </button>
        )
      }
    >
      <button type="button" className="kasten-earlier" onClick={openOnClick(note.path)} {...openMenuHandlers(note.path)}>
        <span className="kasten-earlier-head">
          <span className="kasten-dash-row-icon" aria-hidden="true">
            <IconOrEmoji icon={iconOf(note)} />
          </span>
          <span className="kasten-earlier-title" title={title}>
            {title}
          </span>
        </span>
        {excerpt && excerpt !== title && <span className="kasten-earlier-text">{excerpt}</span>}
        <span className="kasten-earlier-when">{when(note, today)}</span>
      </button>
    </DashCard>
  );
}
