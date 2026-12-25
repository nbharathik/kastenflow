// "Results waiting from Weekly review", a quiet line in the Inbox and where
// Home tells of agents. Nothing is drawn while nothing waits.

import "./waiting.css";

import { Icon } from "../../ui/Icon";
import { openAutomation } from "./requests";
import { useAutomations, waitingOf } from "./useAutomations";
import { waitingWords } from "./words";

export function Waiting() {
  const { list } = useAutomations();
  const waiting = waitingOf(list);
  if (waiting.length === 0) return null;
  return (
    <p className="kasten-auto-waiting">
      <Icon name="zap" className="size-[14px] text-faint" />
      <span>{waitingWords(waiting.map((one) => one.title))}</span>
      <span aria-hidden="true">·</span>
      <button type="button" onClick={() => openAutomation(waiting.length === 1 ? waiting[0]!.path : undefined)}>
        Look
      </button>
    </p>
  );
}
