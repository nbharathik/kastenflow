// What the project journal peek shows and does: the project's days (paged),
// the text of the day being looked at, and adding an entry. Every write is the
// core's `journalAppend`, one commit per entry.

import { useCallback, useEffect, useRef, useState } from "react";

import { said } from "../../../lib/said";
import type { NoteFile, ProjectJournalDay, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { useWorkspace } from "../../workspace/store";
import { timedLine } from "./entry";
import { openDayRight } from "./open-day";

/** Days asked for at a time. */
export const PAGE = 30;

const bodyOf = (note: NoteFile): string => splitFrontmatter(note.text).body.trim();

export function useProjectJournal(client: VaultClient, folder: string, today: string) {
  const [days, setDays] = useState<ProjectJournalDay[]>([]);
  const [total, setTotal] = useState(0);
  const [title, setTitle] = useState<string | null>(null);
  const [listed, setListed] = useState(false);
  const [viewing, setViewing] = useState(today);
  /** The viewed day's text; null while it is read. */
  const [text, setText] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  /** Counts the reads of a day's text, so an answer that comes late is dropped. */
  const asked = useRef(0);
  /** Counts the project the peek looks at and its lists asked for, for the same reason. */
  const listing = useRef(0);
  const adding = useRef(false);
  const viewingRef = useRef(viewing);
  viewingRef.current = viewing;
  const todayRef = useRef(today);
  todayRef.current = today;
  /** The day's file whose text `text` holds now, so a list that learns of it does not read it a second time. */
  const shown = useRef<string | null>(null);
  const dayPath = days.find((d) => d.date === viewing)?.path ?? null;

  const load = useCallback(
    (count: number) => {
      const turn = ++listing.current;
      return client
        .projectJournalDays(folder, count, 0)
        .then((page) => {
          if (turn !== listing.current) return;
          setDays(page.days);
          setTotal(page.total);
          setTitle(page.projectTitle);
          setListed(true);
        })
        .catch(said("Could not open the journal"));
    },
    [client, folder],
  );

  // Another project: nothing of the last one is shown, and what it was still asking for is dropped. The same project, shown again with its
  // tab, stays on the day it was on and lists as many days; the day's text is read again, as it may have changed meanwhile.
  const of = useRef({ client, folder });
  const listedDays = useRef(0);
  listedDays.current = days.length;
  useEffect(() => {
    if (of.current.client === client && of.current.folder === folder) {
      shown.current = null;
      setMore(false);
      return;
    }
    of.current = { client, folder };
    listedDays.current = 0;
    setDays([]);
    setTotal(0);
    setTitle(null);
    setListed(false);
    setText(null);
    setMore(false);
    setViewing(todayRef.current);
    shown.current = null;
    asked.current++;
  }, [client, folder]);

  useEffect(() => {
    void load(Math.max(PAGE, listedDays.current));
    return () => void listing.current++;
  }, [load]);

  // The window stayed open past midnight: a peek that was on today goes on to the new today.
  const was = useRef(today);
  useEffect(() => {
    if (was.current === today) return;
    const before = was.current;
    was.current = today;
    setViewing((now) => (now === before ? today : now));
  }, [today]);

  // The viewed day's text, once the list says whether it has any.
  useEffect(() => {
    if (!listed) return;
    const turn = ++asked.current;
    if (!dayPath) {
      shown.current = null;
      setText("");
      return;
    }
    // The text of this very file is already shown (an entry just added to a day with no file yet).
    if (shown.current === dayPath) return;
    client
      .read(dayPath)
      .then((note) => {
        if (turn !== asked.current) return;
        shown.current = dayPath;
        setText(bodyOf(note));
      })
      .catch((err: unknown) => {
        if (turn === asked.current) setText("");
        said("Could not read that day")(err);
      });
  }, [client, dayPath, listed]);

  const showMore = useCallback(() => {
    const turn = listing.current;
    setMore(true);
    client
      .projectJournalDays(folder, PAGE, days.length)
      .then((page) => {
        if (turn !== listing.current) return;
        setDays((have) => [...have, ...page.days.filter((d) => !have.some((h) => h.date === d.date))]);
        setTotal(page.total);
      })
      .catch(said("Could not load more days"))
      .finally(() => {
        if (turn === listing.current) setMore(false);
      });
  }, [client, folder, days.length]);

  /** Adds `entry` to today as a timed line. True when it was added. */
  const add = useCallback(
    async (entry: string): Promise<boolean> => {
      if (!entry.trim() || adding.current) return false;
      adding.current = true;
      const turn = listing.current;
      try {
        const note = await client.journalAppend(today, timedLine(entry), null, folder);
        useWorkspace.getState().noteChanged(note.meta);
        // The text is today's: it goes in only if today is the day being looked at now, not one clicked meanwhile.
        if (turn === listing.current && viewingRef.current === today) {
          asked.current++;
          shown.current = note.meta.path;
          setText(bodyOf(note));
        }
        // The days of the project this entry went to; not of another one opened meanwhile.
        if (turn === listing.current) await load(Math.max(PAGE, days.length));
        return true;
      } catch (err) {
        said("Could not add the entry")(err);
        return false;
      } finally {
        adding.current = false;
      }
    },
    [client, folder, today, load, days.length],
  );

  /** Opens the viewed day as a page to the right (made if nobody has written in it yet). */
  const openViewedRight = useCallback((): Promise<string | null> => openDayRight({ client, folder, date: viewing, path: dayPath }), [client, folder, viewing, dayPath]);

  /** Looks at another day: its text is read again. */
  const view = useCallback(
    (date: string) => {
      if (date === viewing) return;
      setText(null);
      shown.current = null;
      setViewing(date);
    },
    [viewing],
  );

  return { days, total, title, listed, viewing, view, text, more, showMore, add, openViewedRight };
}
