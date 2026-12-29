// The active projects one after the other: still active, the next step, the
// deadline, one sentence. Enter goes on, also with nothing changed; every
// answer is written as it is given, so leaving half-way keeps them.

import "./through.css";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { nearDay } from "../../../../../lib/dates";
import { useToday } from "../../../../../lib/use-today";
import type { ProjectStatus } from "../../../../../lib/vault/project-types";
import { Button } from "../../../../../ui/Button";
import { DateField } from "../../../../../ui/DateField";
import { IconOrEmoji } from "../../../../../ui/IconOrEmoji";
import { Modal } from "../../../../../ui/Modal";
import { StatusButton } from "../../../../../ui/StatusMark";
import { lineIcon } from "../../../../../ui/glyph";
import { markReviewed } from "../../../../review-screens/project/pieces";
import { refOfNote } from "../../../../review-screens/project/refs";
import { useHappened } from "../../../../review-screens/use-happened";
import { useWorkspace } from "../../../../workspace/store";
import { noteAt } from "../../../../workspace/tree";
import { changeProjectState } from "../../../state/state-actions";
import { pageOf } from "../../hub-actions";
import { AddStep } from "../AddStep";
import { isActive, type ProjectItem } from "../item";
import { PauseForm } from "../PauseForm";
import { StandingForm, StandingWords } from "../StandingForm";
import { setDeadline, tickStep } from "../step-actions";
import { useTaskKeys } from "../use-task-keys";
import { after, answer, back, begin, happenedLine, isOver, NO_ANSWERS, onward, summaryOf, type Answers, type Question } from "./talk";

const STEPS = 3;
const NAMES: Record<Question, string> = { active: "Still active?", step: "Next step", day: "Deadline", word: "One sentence" };

/** Marks the project as reviewed today, as its review does. */
async function reviewed(path: string): Promise<boolean> {
  const note = noteAt(useWorkspace.getState().notes, path);
  return note ? markReviewed(refOfNote(note)) : false;
}

const STATUSES: readonly { status: ProjectStatus; label: string; key: string }[] = [
  { status: "Active", label: "Still active", key: "a" },
  { status: "Paused", label: "Pause it", key: "p" },
  { status: "Done", label: "It is done", key: "d" },
];

/** Three buttons: Enter keeps it active, ← → go between them, A P D choose. */
function StillActive({ onPick }: { onPick(status: ProjectStatus): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => void box.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const buttons = [...(box.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const picked = STATUSES.find((s) => s.key === event.key.toLowerCase());
    if (step !== 0) buttons[Math.max(0, Math.min(buttons.length - 1, at + step))]?.focus();
    else if (picked) onPick(picked.status);
    else return;
    event.preventDefault();
  };
  return (
    <div ref={box} role="group" aria-label={NAMES.active} className="kasten-through-choices" onKeyDown={onKeyDown}>
      {STATUSES.map(({ status, label, key }) => (
        <Button key={status} aria-keyshortcuts={key.toUpperCase()} onClick={() => onPick(status)}>
          {label}
        </Button>
      ))}
    </div>
  );
}

interface CardProps {
  item: ProjectItem;
  question: Question;
  answers: Answers;
  ask(question: Question): void;
  /** Writes down what was answered. */
  note(change: (had: Answers) => Partial<Answers>): void;
  /** The next question, or the next project after the last. */
  next(): void;
  /** The project is settled: marked as reviewed, and on to the next. */
  finish(): void;
}

function Card({ item, question, answers, ask, note, next, finish }: CardProps) {
  const today = useToday();
  const keys = useTaskKeys();
  const [pausing, setPausing] = useState(false);
  const { happened } = useHappened({ since: "review", project: item.folder, day: today });
  const done = happened?.done.slice(0, 3).map((t) => t.text) ?? [];

  const pick = async (status: ProjectStatus) => {
    if (status === "Active") return next();
    if (status === "Paused") return setPausing(true);
    if (!(await changeProjectState(pageOf(item.s), { status }))) return;
    note(() => ({ status }));
    finish();
  };
  const tell: Record<Question, ReactNode> = {
    active: item.s.status,
    step: item.next?.title ?? "None yet",
    day: item.due ? nearDay(item.due, today) : "None",
    word: item.standing ? <StandingWords standing={item.standing} /> : "None yet",
  };
  const form: Record<Question, ReactNode> = {
    active: pausing ? (
      <PauseForm
        among
        page={pageOf(item.s)}
        onCancel={() => setPausing(false)}
        onDone={() => {
          note(() => ({ status: "Paused" }));
          finish();
        }}
      />
    ) : (
      <StillActive onPick={(status) => void pick(status)} />
    ),
    step: (
      <>
        {item.steps.length > 0 && (
          <ul className="kasten-through-steps">
            {item.steps.slice(0, STEPS).map((step) => (
              <li key={step.id}>
                <StatusButton status={step.status} does={`Tick “${step.title}”`} onPress={() => void tickStep(step, keys).then(() => note((had) => ({ ticked: had.ticked + 1 })))} />
                <span>{step.title}</span>
                {step.due && <time data-late={step.due < today || undefined}>{nearDay(step.due, today)}</time>}
              </li>
            ))}
          </ul>
        )}
        <AddStep
          folder={item.folder}
          title={item.title}
          autoFocus
          placeholder={item.steps.length > 0 ? "Add a step, or Enter to go on" : "What is the next step?"}
          onNothing={next}
          onAdded={() => note((had) => ({ steps: had.steps + 1 }))}
        />
      </>
    ),
    day: (
      <DateField
        autoFocus
        value={item.due ?? ""}
        label={`Deadline of “${item.title}”`}
        onChange={(day) => void setDeadline(item, day).then((kept) => kept && note(() => ({ day })))}
        onLeave={(how) => (how === "enter" || how === "pick" || how === "next") && next()}
      />
    ),
    word: (
      <StandingForm
        project={{ path: item.s.path, title: item.title }}
        standing={item.standing}
        autoFocus
        onDone={(kept) => {
          if (kept) note(() => ({ word: true }));
          finish();
        }}
      />
    ),
  };
  const questions = Object.keys(NAMES) as Question[];
  return (
    <>
      <h2 className="kasten-through-title">
        <IconOrEmoji icon={item.s.icon ?? lineIcon("project")} />
        <span>{item.title}</span>
      </h2>
      <p className="kasten-through-since">
        {happened ? (
          <>
            Since {nearDay(happened.from, today)}: {happenedLine(happened)}
            {done.length > 0 && <span title={done.join("\n")}>{` (${done.join("; ")})`}</span>}
          </>
        ) : (
          "\u00a0"
        )}
      </p>
      <ol className="kasten-through-questions">
        {questions.map((q) => (
          <li key={q} data-now={q === question || undefined}>
            <button type="button" aria-expanded={q === question} onClick={() => ask(q)}>
              {NAMES[q]}
            </button>
            <div>{q === question ? form[q] : <span className="kasten-through-was">{tell[q]}</span>}</div>
          </li>
        ))}
      </ol>
      {(answers.steps > 0 || answers.ticked > 0) && (
        <p className="sr-only" role="status">{`${answers.steps} added, ${answers.ticked} ticked`}</p>
      )}
    </>
  );
}

export function GoThrough({ items, onClose }: { items: readonly ProjectItem[]; onClose(): void }) {
  const [talk, setTalk] = useState(() => begin(items.filter((i) => isActive(i.s)).map((i) => i.folder)));
  const byFolder = useMemo(() => new Map(items.map((i) => [i.folder, i])), [items]);
  const folder = talk.folders[talk.at];
  const item = folder === undefined ? undefined : byFolder.get(folder);
  /** The project whose review is being written: a second Enter does not do it twice. */
  const ending = useRef<string | null>(null);

  // A project that was moved to the trash meanwhile is passed over.
  const gone = folder !== undefined && item === undefined;
  useEffect(() => {
    if (gone) setTalk(onward);
  }, [gone]);

  const finish = useCallback(() => {
    if (!item || ending.current === item.folder) return;
    const mine = item.folder;
    ending.current = mine;
    void reviewed(item.s.path).then((kept) => {
      ending.current = null;
      setTalk((t) => {
        const told = kept ? answer(t, mine, () => ({ reviewed: true })) : t;
        return t.folders[t.at] === mine ? onward(told) : told;
      });
    });
  }, [item]);
  const next = () => {
    const question = after(talk.question);
    if (question) setTalk((t) => ({ ...t, question }));
    else finish();
  };
  const over = isOver(talk);
  const none = talk.folders.length === 0;

  return (
    <Modal label="Go through your projects" onClose={onClose} className="ui-dialog kasten-through">
      <div
        className="contents"
        onKeyDown={(event) => {
          if (over || event.defaultPrevented) return;
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) finish();
          else if (event.key === "PageDown") setTalk(onward);
          else if (event.key === "PageUp") setTalk(back);
          else return;
          event.preventDefault();
        }}
      >
        {over || none ? (
          <End talk={talk} none={none} onClose={onClose} />
        ) : (
          item && (
            <>
              <div className="kasten-through-top">
                <span role="status">{`${talk.at + 1} of ${talk.folders.length}`}</span>
                <progress max={talk.folders.length} value={talk.at} aria-hidden="true" />
              </div>
              <Card
                key={item.folder}
                item={item}
                question={talk.question}
                answers={talk.answers[item.folder] ?? NO_ANSWERS}
                ask={(question) => setTalk((t) => ({ ...t, question }))}
                note={(change) => setTalk((t) => answer(t, item.folder, change))}
                next={next}
                finish={finish}
              />
              <footer className="ui-dialog-foot">
                {talk.at > 0 && (
                  <Button tone="quiet" className="mr-auto" title="Page up" onClick={() => setTalk(back)}>
                    Back
                  </Button>
                )}
                <Button title="On to the next one, not marked as reviewed (Page down)" onClick={() => setTalk(onward)}>Skip</Button>
                <Button tone="primary" title="Marks it as reviewed today (Ctrl+Enter)" onClick={finish}>
                  Next project
                </Button>
              </footer>
            </>
          )
        )}
      </div>
    </Modal>
  );
}

function End({ talk, none, onClose }: { talk: ReturnType<typeof begin>; none: boolean; onClose(): void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => void button.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <h2 className="ui-dialog-title">{none ? "No active projects" : "That is all of them"}</h2>
      <div className="ui-dialog-body" role="status">
        {none ? (
          <p>There is nothing to go through.</p>
        ) : (
          <ul className="kasten-through-end">
            {summaryOf(talk).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button ref={button} tone="primary" onClick={onClose}>
          Close
        </Button>
      </footer>
    </>
  );
}
