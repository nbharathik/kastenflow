// "Start here" on Home: six first steps that tick themselves, each with
// "Show me". Closed with one click, for good.

import "./start-here.css";

import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Kbd } from "../../ui/Kbd";
import { useKeyLabel } from "../shortcuts/store";
import { useWorkspace } from "../workspace/store";
import { useStartHere, useStarting } from "./model";
import { STEPS, type Step } from "./places";
import { showMe } from "./show-me";

export function StartHere() {
  const starting = useStarting();
  const done = useStartHere((s) => s.record?.done);
  if (!starting || !done) return null;
  const all = done.length >= STEPS.length;
  return (
    <section className="kasten-first-steps" aria-labelledby="start-here">
      <header>
        <h2 id="start-here">Start here</h2>
        <p role="status">{all ? "All done. The rest is yours." : `${done.length} of ${STEPS.length}`}</p>
        <Button tone="quiet" size="sm" onClick={() => void useWorkspace.getState().takeTour()}>
          Open the Welcome page
        </Button>
        <IconButton icon="close" size="sm" label="Close Start here" title="Close for good" onClick={() => useStartHere.getState().close()} />
      </header>
      <ul>
        {STEPS.map((step) => (
          <StepRow key={step.id} step={step} done={done.includes(step.id)} />
        ))}
      </ul>
    </section>
  );
}

function StepRow({ step, done }: { step: Step; done: boolean }) {
  const key = useKeyLabel(step.command ?? "");
  return (
    <li data-done={done ? "" : undefined}>
      <Icon name={done ? "circle-check" : step.icon} className="size-4" />
      <span className="kasten-first-steps-label">
        {step.label}
        {done && <span className="sr-only">, done</span>}
      </span>
      {!done && key && <Kbd keys={key} />}
      {!done && (
        <Button tone="quiet" size="sm" aria-label={`Show me: ${step.label}`} onClick={() => showMe(step)}>
          Show me
        </Button>
      )}
    </li>
  );
}
