// A project's next step where it stands in a list: a mark that ticks it, its
// words, which open the page it is on, and its day. With none, the line to
// type one in is right there.

import { useEffect, useRef, useState } from "react";

import { nearDay } from "../../../../lib/dates";
import { useRowState } from "../../../../ui/Row";
import { StatusMark } from "../../../../ui/StatusMark";
import { howFrom, useWorkspace } from "../../../workspace/store";
import type { TaskItem, TaskKeys } from "../../tasks/model";
import { undoLast } from "../../../workspace/undo";
import { AddStep } from "./AddStep";
import type { ProjectItem } from "./item";
import { namedPage } from "./latest";
import { tickStep } from "./step-actions";
import { pauseWords } from "./ways/columns";

/** How long a row says where a line went. */
const WENT_MS = 5000;

interface Props {
  item: ProjectItem;
  today: string;
  keys: TaskKeys;
  /** The line to type in stands here now. */
  typing: boolean;
  onType(folder: string | null): void;
}

export function StepCell({ item, today, keys, typing, onType }: Props) {
  // Only the row the keys are on has stops for Tab in it.
  const tab = useRowState(item.folder).current ? 0 : -1;
  const { folder, title, next, s } = item;
  const [went, setWent] = useState<string | null>(null);
  useEffect(() => {
    if (went === null) return;
    const timer = setTimeout(() => setWent(null), WENT_MS);
    return () => clearTimeout(timer);
  }, [went]);
  if (typing) return <TypeStep item={item} onClose={() => onType(null)} onWent={setWent} />;
  if (went)
    return (
      <span className="kasten-prow-went" role="status">
        {went}
        <button type="button" onClick={() => (setWent(null), void undoLast())}>
          Undo
        </button>
      </span>
    );
  // A paused project asks for nothing: it says what it waits for.
  const paused = pauseWords(item, today);
  if (paused)
    return (
      <span className="kasten-prow-quiet" title={`Paused ${paused}`}>
        {paused}
      </span>
    );
  if (next) return <StepLine step={next} guessed={item.guessed} today={today} keys={keys} tab={tab} />;
  if (s.archived || s.status !== "Active") return null;
  return (
    <button type="button" tabIndex={tab} className="kasten-prow-add" aria-label={`Add the next step to “${title}”`} title="Add the next step (A)" onClick={() => onType(folder)}>
      Add the next step
    </button>
  );
}

export function StepLine({ step, guessed, today, keys, tab }: { step: TaskItem; /** The first open one, not one the person picked: it is paler. */ guessed?: boolean; today: string; keys: TaskKeys; tab: 0 | -1 }) {
  const late = step.due !== null && step.due < today;
  return (
    <span className="kasten-prow-step" data-guessed={guessed || undefined}>
      <button type="button" tabIndex={tab} className="ui-status-button" aria-label={`Tick ${step.title}`} title="Done (T)" onClick={() => void tickStep(step, keys)}>
        <StatusMark status={step.status} label="" />
      </button>
      <button type="button" tabIndex={-1} className="kasten-prow-words" title={step.from ? `Open ${step.from}` : "Open the task"} onClick={(event) => useWorkspace.getState().openPath(step.path, howFrom(event))}>
        {step.title}
      </button>
      {step.due && (
        <time dateTime={step.due} className={late ? "kasten-prow-late" : undefined}>
          {nearDay(step.due, today).replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase())}
        </time>
      )}
    </span>
  );
}

/** The line while it is typed in. Enter adds the step, Ctrl+Enter makes a page of it, Escape and leaving it empty let go; words that were not added yet are not thrown away by a press elsewhere. */
function TypeStep({ item, onClose, onWent }: { item: ProjectItem; onClose(): void; onWent(words: string): void }) {
  const box = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  /** Back to the list, which has the keys. */
  const back = () => {
    const list = box.current?.closest<HTMLElement>("[data-list-keys]");
    close.current();
    list?.focus({ preventScroll: true });
  };
  return (
    <span
      ref={box}
      className="kasten-prow-typing"
      data-own-click=""
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          const words = (event.target as HTMLInputElement).value;
          if (!words.trim() || event.repeat) return;
          void namedPage(item.folder, words).then((made) => {
            if (!made) return;
            back();
            onWent("Now a page in it");
          });
          return;
        }
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        back();
      }}
      onBlur={(event) => {
        const field = event.target as HTMLInputElement;
        if (document.hasFocus() && !field.value?.trim()) close.current();
      }}
    >
      <AddStep folder={item.folder} title={item.title} placeholder={`${item.next ? "Add a to-do" : "What comes next?"} (Ctrl+Enter: a page)`} autoFocus onNothing={back} onAdded={() => (back(), onWent("Added to its page"))} />
    </span>
  );
}
