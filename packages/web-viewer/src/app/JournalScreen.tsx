// The journal by day: a list of days, and one day with its page and the
// lines that were captured for it.

import { useEffect, useState } from "react";

import { addDays, isDay } from "../core/dates";
import type { NoteInfo } from "../core/note";
import { dayName } from "../core/vault";
import type { Drawn } from "../engine/library";
import { useApp, useSession, useToday } from "./context";
import { setCommands } from "./page/maths";
import { PageView } from "./page/PageView";
import { Empty, Go, Icon, Long, Row, Unsent } from "./parts";
import { Screen, StatusLine } from "./Screen";

export function JournalScreen() {
  const vault = useSession((s) => s.vault);
  const today = useToday();
  const days = vault.days();
  const listed = days.includes(today) ? days : [today, ...days];
  return (
    <Screen route={{ at: "journal" }} title="Journal">
      <StatusLine />
      <ul className="rows days">
        <Long items={listed}>
          {(day) => {
            const page = vault.journalPage(day);
            const lines = vault.lines.get(day) ?? [];
            const words = [page?.excerpt, ...lines.map((line) => line.title)].filter(Boolean).join(" · ");
            return <Row key={day} to={{ at: "day", id: day }} title={dayName(day, today, "long")} under={words || (day === today ? "Nothing written yet" : undefined)} />;
          }}
        </Long>
      </ul>
    </Screen>
  );
}

export function DayScreen({ id }: { id: string }) {
  const { nav, prefs } = useApp();
  const vault = useSession((s) => s.vault);
  const today = useToday();
  const day = isDay(id) ? id : today;
  const page = vault.journalPage(day);
  const lines = vault.lines.get(day) ?? [];
  const days = vault.days();
  const before = days.find((other) => other < day);
  const after = days.findLast((other) => other > day);
  return (
    <Screen
      route={{ at: "day", id }}
      title={dayName(day, today, "long")}
      side={
        <>
          <Step label="The day before" icon="chevron-left" day={before} />
          <Step label="The day after" icon="chevron" day={after} />
        </>
      }
    >
      {page && <JournalPage note={page} />}
      {lines.length > 0 && (
        <section className="group lines">
          <h2 className="group-name">Captured on the web</h2>
          <ul>
            {lines.map((line) => (
              <Line key={line.path} note={line} />
            ))}
          </ul>
        </section>
      )}
      {!page && lines.length === 0 && <Empty icon="journal" title={day > today ? "Nothing here yet" : "Nothing written on this day"} />}
      {day === today && (
        <p className="after">
          <button
            type="button"
            className="button plain"
            onClick={() => {
              prefs.setDraft({ ...prefs.getDraft(), journal: true });
              prefs.tell();
              nav.tab("capture");
            }}
          >
            <Icon name="plus" /> Add a line
          </button>
        </p>
      )}
      <p className="whisper">{days.includes(addDays(day, -1)) || !before ? "" : `The last day before this one is ${dayName(before, today)}.`}</p>
    </Screen>
  );
}

function Step({ label, icon, day }: { label: string; icon: "chevron-left" | "chevron"; day: string | undefined }) {
  if (!day) return <span className="icon-button off" aria-hidden="true"><Icon name={icon} /></span>;
  return (
    <Go to={{ at: "day", id: day }} className="icon-button" label={label}>
      <Icon name={icon} />
    </Go>
  );
}

function JournalPage({ note }: { note: NoteInfo }) {
  const drawn = useDrawn(note.path);
  return drawn ? <PageView page={drawn.page} path={note.path} /> : null;
}

/** A captured line, whole, with the time it was written. */
function Line({ note }: { note: NoteInfo }) {
  const drawn = useDrawn(note.path);
  const stuck = useSession((s) => s.waiting.get(note.path)?.stuck !== undefined);
  return (
    <li className="line">
      <div className="line-head">
        <time dateTime={note.created}>{note.created.slice(11, 16)}</time>
        {stuck ? (
          <Go to={{ at: "note", id: note.path }} className="line-stuck">
            <Unsent path={note.path} />
          </Go>
        ) : (
          <Unsent path={note.path} />
        )}
      </div>
      {drawn ? <PageView page={drawn.page} path={note.path} whole /> : <p>{note.title}</p>}
    </li>
  );
}

/** A note read by the worker, read again when its file changes; undefined while it is on its way, null when it cannot be had. */
export function useDrawn(path: string): Drawn | null | undefined {
  const { session } = useApp();
  const [drawn, setDrawn] = useState<Drawn | null>();
  const [round, setRound] = useState(0);
  const text = useSession((s) => s.waiting.get(path)?.text);
  const sha = useSession((s) => s.vault.at(path)?.sha);
  useEffect(() => {
    let gone = false;
    const show = async () => {
      let found = await session.engine.page(path, text);
      if (!found && (await session.fetchNote(path))) found = await session.engine.page(path);
      if (found) setCommands(found.maths);
      if (!gone) setDrawn(found);
    };
    show().catch(() => !gone && setDrawn((before) => before ?? null));
    return () => {
      gone = true;
    };
  }, [session, path, text, sha, round]);
  // What could not be had is asked for again after each new look at GitHub, and only then.
  const checked = useSession((s) => s.sync.checked);
  useEffect(() => {
    if (drawn === null) setRound((n) => n + 1);
  }, [checked]);
  return drawn;
}
