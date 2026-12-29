// The calculated cells of a tag database: asked of the core with this
// window's own day whenever the notes or the formulas change, laid over the
// rows, and the reasons for empty cells kept for the views to show. The
// previous answer stays on screen while a new one is worked out.

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

import { isoDay } from "../../../lib/dates";
import type { FormulaFill, NoteMeta, TagSchema, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { useSteady } from "../steady";
import { formulaDefs, NO_PROBLEMS, withFormulas, type CellProblems } from "./rows";

export interface FormulaRows {
  /** The rows, formulas filled in. */
  notes: NoteMeta[];
  problems: CellProblems;
}

interface Answer {
  for: string;
  answer: FormulaFill;
}

/** The last answers of a vault, so that a database opened again shows them at once; a few, since each holds a value for every row. */
const answers = new WeakMap<VaultClient, Map<string, Answer>>();
const MAX_ANSWERS = 4;

function keep(client: VaultClient, answer: Answer): Answer {
  const known = answers.get(client) ?? new Map<string, Answer>();
  answers.set(client, known);
  known.delete(answer.for);
  known.set(answer.for, answer);
  if (known.size > MAX_ANSWERS) known.delete(known.keys().next().value!);
  return answer;
}

/** Calculates a tag's formulas for `notes`; a tag with none costs nothing. */
export function useFormulaRows(tag: string, schema: TagSchema | null, notes: NoteMeta[]): FormulaRows {
  const client = useWorkspace((s) => s.client);
  const formulas = useMemo(() => formulaDefs(schema), [schema]);
  // A new formula or a changed one means new answers.
  const signature = formulas.map((d) => `${d.key}=${d.formula ?? ""}`).join("\n");
  const asked = `${tag}\n${signature}`;
  // Any note may count: a formula reads the notes a relation names, and the links to a page.
  const vault = useWorkspace((s) => (signature === "" ? null : s.notes));
  const [fill, setFill] = useState<Answer | null>(null);
  useEffect(() => {
    if (!client || signature === "") return;
    let current = true;
    client.tagFormulas(tag, isoDay(new Date())).then(
      (answer) => current && setFill(keep(client, { for: asked, answer })),
      () => {
        // No answer, so none is shown: not an older one either.
        answers.get(client)?.delete(asked);
        if (current) setFill(null);
      },
    );
    return () => {
      current = false;
    };
  }, [client, tag, signature, asked, vault]);
  const before = signature === "" || !client ? undefined : answers.get(client)?.get(asked);
  const answer = signature === "" ? null : ((fill?.for === asked ? fill : before)?.answer ?? null);
  const rows = useSteady(useMemo(() => (signature === "" ? notes : withFormulas(notes, answer)), [notes, answer, signature]));
  const problems = useSteadyProblems(answer?.problems ?? NO_PROBLEMS);
  return useMemo(() => ({ notes: rows, problems }), [rows, problems]);
}

/** The reasons of the answer before while the new one gives the same: every row reads them. */
function useSteadyProblems(problems: CellProblems): CellProblems {
  const before = useRef(problems);
  return useMemo(() => (before.current = JSON.stringify(before.current) === JSON.stringify(problems) ? before.current : problems), [problems]);
}

const Problems = createContext<CellProblems>(NO_PROBLEMS);

/** Gives the views of one database the reasons for its empty calculated cells. */
export const FormulaProblems = Problems.Provider;

/** Why this note's calculated cell has no value, or null. */
export function useCellProblem(path: string, key: string): string | null {
  return useContext(Problems)[path]?.[key] ?? null;
}

/** Why each of this note's calculated cells has no value, if any. */
export function useRowProblems(path: string): Record<string, string> | undefined {
  return useContext(Problems)[path];
}
