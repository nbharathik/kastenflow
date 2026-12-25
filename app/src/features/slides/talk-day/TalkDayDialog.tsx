import "./talk-day.css";

import type { TalkDay } from "@kasten-slides/wasm";
import { type FormEvent, useState } from "react";

import { useToday } from "../../../lib/use-today";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Disclosure } from "../../../ui/Disclosure";
import { Modal } from "../../../ui/Modal";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { closeTalkRequest, type TalkRequest } from "./ask";
import { useTalkFacts } from "./facts";
import { LONGEST, readTalk, type TalkWords } from "./read";
import type { KeepsGiven } from "./TalkDayHost";
import { awayWords, givenName, talkWords } from "./words";

type Field = keyof TalkWords;

const wordsOf = (talk: TalkDay | null): TalkWords => ({
  ...(talk?.day ? { day: talk.day } : {}),
  ...(talk?.time ? { time: talk.time } : {}),
  ...(talk?.minutes ? { minutes: talk.minutes } : {}),
  ...(talk?.place ? { place: talk.place } : {}),
  ...(talk?.audience ? { audience: talk.audience } : {}),
});

/** The day as it is to be written: what this window has no field for is kept. */
export function talkOf(now: TalkDay | null, day: string, { time, minutes, place, audience }: TalkWords, handIn: { file: string; by: string | null }): TalkDay {
  const { time: _t, minutes: _m, place: _p, audience: _a, handIn: asked, ...kept } = now ?? { day };
  return {
    ...kept,
    day,
    ...(time ? { time } : {}),
    ...(minutes ? { minutes } : {}),
    ...(place?.trim() ? { place: place.trim() } : {}),
    ...(audience?.trim() ? { audience: audience.trim() } : {}),
    ...(handIn.file ? { handIn: handInOf(asked, handIn) } : {}),
  };
}

function handInOf(asked: TalkDay["handIn"], { file, by }: { file: string; by: string | null }): NonNullable<TalkDay["handIn"]> {
  const { by: _, at, mark, ...kept } = asked ?? { file };
  // A file made under another name was not the one that is asked for now.
  const made = asked?.file === file ? { ...(at ? { at } : {}), ...(mark ? { mark } : {}) } : {};
  return { ...kept, file, ...(by ? { by } : {}), ...made };
}

/** Says when a deck is given: in one line of words, read as it is typed, and in a field for each part, to put right what was read. */
export default function TalkDayDialog({ request, keepGiven, givenVersions }: { request: TalkRequest } & KeepsGiven) {
  const { deck, what } = request;
  const again = what === "again";
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const now = useTalkFacts((s) => s.facts.get(deck.path)?.talk ?? null);
  // Given again, only the length is likely to be the same.
  const [start] = useState<TalkWords>(() => (again ? wordsOf(now && { day: "", minutes: now.minutes ?? null }) : wordsOf(now)));
  const [typed, setTyped] = useState("");
  /** What was put right by hand, which the words no longer change. */
  const [own, setOwn] = useState<TalkWords>({});
  const [file, setFile] = useState(again ? "" : (now?.handIn?.file ?? ""));
  const [by, setBy] = useState<string | null>(again ? null : (now?.handIn?.by ?? null));
  const [busy, setBusy] = useState(false);

  const read = readTalk(typed, { weekStart });
  const fields: TalkWords = { ...start, ...read, ...own };
  const set = <F extends Field>(field: F, value: TalkWords[F] | undefined) => setOwn((before) => ({ ...before, [field]: value }));
  const understood = talkWords(read);
  const ready = Boolean(fields.day) && !busy;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { client, toast } = useWorkspace.getState();
    const { day } = fields;
    if (!client || !day || busy) return;
    setBusy(true);
    try {
      const { fileName } = await import("./files");
      const asked = { file: fileName(file), by };
      if (again) {
        const { giveAgain } = await import("./again");
        const info = { modified: 0, size: 0, slides: 0, problem: null, ...deck, project: deck.project ?? null };
        // The slides as they were given last are kept before there are two of them, unless they are kept already.
        if (keepGiven && now && now.day < today) {
          const kept = (await givenVersions?.(client, info)) ?? [];
          if (kept.length === 0) await keepGiven(client, info, givenName(now));
        }
        const path = await giveAgain(client, deck, talkOf(null, day, fields, asked));
        toast(`“${deck.title}” is given again: ${talkWords({ day, ...(fields.place ? { place: fields.place } : {}) })}`, { label: "Undo", run: (say) => useWorkspace.getState().trash(path, true, say) });
        closeTalkRequest();
      } else {
        const { saveTalk, toldTalk } = await import("./save");
        const message = now ? "deck: change the day of the talk" : "deck: set the day of the talk";
        const done = await toldTalk(`“${deck.title}”: ${talkWords({ day, ...(fields.time ? { time: fields.time } : {}) })}`, () => saveTalk(client, deck.path, message, (before) => talkOf(before, day, fields, asked)));
        if (done) closeTalkRequest();
      }
    } catch (error) {
      toast(`Not saved: ${error instanceof Error ? error.message : String(error)}`, "failed");
    } finally {
      setBusy(false);
    }
  };

  const title = again ? `Give “${deck.title}” again` : `When is “${deck.title}” given?`;
  return (
    <Modal label={title} onClose={closeTalkRequest} className="ui-dialog">
      <form onSubmit={(event) => void save(event)} className="contents">
        <h2 className="ui-dialog-title">{title}</h2>
        <div className="ui-dialog-body">
          <input className="ui-field" autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Friday at 10, 15 minutes, Room 4" aria-label="The talk in words" autoComplete="off" spellCheck={false} />
          <p className="td-read" aria-live="polite">
            {typed.trim() === "" ? "" : understood === "" ? "Nothing understood yet" : understood + (read.day ? `, ${awayWords(read.day, today)}` : "")}
          </p>
          <div className="td-fields">
            <div className="td-field is-wide">
              <span aria-hidden="true">Day and time</span>
              <DateField
                label="Day and time"
                time
                value={fields.day ? fields.day + (fields.time ? `T${fields.time}` : "") : ""}
                onChange={(value) => {
                  set("day", value?.slice(0, 10));
                  set("time", value && value.length > 10 ? value.slice(11, 16) : undefined);
                }}
              />
            </div>
            <label className="td-field">
              Minutes
              <input className="ui-field" type="number" min={1} max={LONGEST} value={fields.minutes ?? ""} onChange={(event) => set("minutes", event.target.value === "" ? undefined : Math.round(event.target.valueAsNumber))} />
            </label>
            <label className="td-field">
              Place
              <input className="ui-field" maxLength={200} value={fields.place ?? ""} onChange={(event) => set("place", event.target.value)} />
            </label>
            <label className="td-field is-wide">
              Audience
              <input className="ui-field" maxLength={200} value={fields.audience ?? ""} onChange={(event) => set("audience", event.target.value)} />
            </label>
          </div>
          <Disclosure title="A file to hand in" defaultOpen={file !== ""}>
            <div className="td-fields">
              <label className="td-field is-wide">
                Its name, ending in .pdf or .pptx
                <input className="ui-field" maxLength={190} value={file} onChange={(event) => setFile(event.target.value)} autoComplete="off" spellCheck={false} />
              </label>
              <div className="td-field is-wide">
                <span aria-hidden="true">Hand in by</span>
                <DateField label="Hand in by" value={by ?? ""} onChange={(value) => setBy(value?.slice(0, 10) ?? null)} />
              </div>
            </div>
          </Disclosure>
        </div>
        <footer className="ui-dialog-foot">
          <Button onClick={closeTalkRequest}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={!ready}>
            {again ? "Make the copy" : "Save"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
