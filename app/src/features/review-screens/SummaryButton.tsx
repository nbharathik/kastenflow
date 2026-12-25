// "Write a summary" under a review: the person's own AI provider is asked
// once, when pressed, and what it writes goes to the review. The hint says
// what is sent before anything is.

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "../../ui/Button";
import type { Sendable } from "./summary";

interface Props {
  /** The review's name. */
  title: string;
  /** The review as it would be saved, less what is hidden from AI; read when the button is pressed. */
  review: () => Promise<Sendable>;
  onSummary: (text: string) => void;
}

type State = { kind: "idle" | "writing" | "setup" } | { kind: "done"; note: string | null } | { kind: "failed"; reason: string };

export function SummaryButton({ title, review, onSummary }: Props) {
  const hint = useId();
  const [state, setState] = useState<State>({ kind: "idle" });
  const run = useRef<AbortController | null>(null);

  // Leaving the review stops the answer: nothing goes on being written for a screen that is gone.
  useEffect(
    () => () => {
      run.current?.abort();
      run.current = null;
      setState((was) => (was.kind === "writing" ? { kind: "idle" } : was));
    },
    [],
  );

  const press = async () => {
    if (run.current) {
      run.current.abort();
      run.current = null;
      setState({ kind: "idle" });
      return;
    }
    const mine = new AbortController();
    run.current = mine;
    setState({ kind: "writing" });
    let next: State;
    try {
      const { summarise } = await import("./summary");
      const summed = mine.signal.aborted ? ({ kind: "stopped" } as const) : await summarise(title, await review(), mine.signal);
      // Stopped, left or asked again meanwhile: this answer is nobody's.
      if (run.current !== mine) return;
      if (summed.kind === "done") {
        onSummary(summed.text);
        next = { kind: "done", note: summed.note };
      } else next = summed.kind === "stopped" ? { kind: "idle" } : summed;
    } catch (err) {
      if (run.current !== mine) return;
      next = { kind: "failed", reason: err instanceof Error ? err.message : String(err) };
    }
    run.current = null;
    setState(next);
  };

  const setUp = async () => {
    const { openProviders } = await import("./summary");
    openProviders();
  };

  const writing = state.kind === "writing";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button icon={writing ? "stop" : "sparkle"} aria-describedby={hint} onClick={() => void press()}>
        {writing ? "Stop" : "Write a summary"}
      </Button>
      {state.kind === "setup" && <Button onClick={() => void setUp()}>Set up AI</Button>}
      <span id={hint} role={state.kind === "failed" ? "alert" : "status"} className={`text-12 ${state.kind === "failed" ? "text-danger" : "text-muted"}`}>
        {words(state)}
      </span>
    </div>
  );
}

function words(state: State): string {
  switch (state.kind) {
    case "writing":
      return "Writing a summary…";
    case "setup":
      return "A summary needs an AI set up in Settings, and there is none yet. Nothing was sent.";
    case "failed":
      return `The summary was not written. ${state.reason}`;
    case "done":
      return `Summary written. ${state.note ?? "Check it against the review."}`;
    default:
      return "Sends the text of this review to the AI set up in Settings, once, when you press it. What is hidden from AI stays out.";
  }
}
