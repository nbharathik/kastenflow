// Settings → AI → Limits of one answer: how much the chat's assistant may do
// in one go (steps, tool calls, minutes) before it pauses and waits for
// Continue. A pause is not a failure: it keeps everything it has done.

import { useEffect, useState } from "react";

import { BUDGET_LIMITS, DEFAULT_BUDGETS, type ChatBudgets } from "../../../chat/agent-types";
import { useChat } from "../../../chat/store";
import { useWorkspace } from "../../store";
import { NumberBox } from "./NumberBox";
import { Group, resetOf, Row } from "./parts";

type Key = keyof ChatBudgets;

const ROWS: { key: Key; id: string; unit: string }[] = [
  { key: "rounds", id: "ai.budgetRounds", unit: "steps" },
  { key: "calls", id: "ai.budgetCalls", unit: "tool calls" },
  { key: "minutes", id: "ai.budgetMinutes", unit: "minutes" },
];

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function AgentLimits() {
  const [budgets, setBudgets] = useState<ChatBudgets | null>(null);
  const toast = useWorkspace((s) => s.toast);

  useEffect(() => {
    let live = true;
    useChat
      .getState()
      .ensure()
      .budgets()
      .then(
        (found) => live && setBudgets(found),
        () => {},
      );
    return () => {
      live = false;
    };
  }, []);

  /** `value` is within its range already: the box sees to that. */
  const save = async (key: Key, value: number) => {
    if (!budgets) return;
    const chat = useChat.getState().ensure();
    if (value === budgets[key]) return;
    try {
      // As they are now: another one may have changed since this was drawn.
      const next = { ...(await chat.budgets()), [key]: value };
      await chat.setBudgets(next);
      setBudgets(next);
      toast("Saved the new limit");
    } catch (err) {
      toast(message(err), "failed");
    }
  };

  return (
    <Group title="Limits of one answer" sub help="How much the assistant may do in one go before it pauses. A pause keeps everything it has done: press Continue to let it go on with a fresh allowance.">
      {ROWS.map(({ key, id, unit }) => {
        const shown = budgets?.[key] ?? DEFAULT_BUDGETS[key];
        return (
          <Row key={key} id={id} {...(budgets ? resetOf(shown, DEFAULT_BUDGETS[key], (usual) => save(key, usual)) : {})}>
            <label className="flex items-center gap-1.5 text-13 text-muted">
              <NumberBox label={ROW_LABELS[key]} value={shown} {...BUDGET_LIMITS[key]} disabled={!budgets} className="ui-field kasten-set-number" onSave={(next) => void save(key, next)} />
              {unit}
            </label>
          </Row>
        );
      })}
    </Group>
  );
}

/** The names of the fields, as the index has them. */
const ROW_LABELS: Record<Key, string> = { rounds: "Steps in one go", calls: "Tool calls in one go", minutes: "Minutes in one go" };
