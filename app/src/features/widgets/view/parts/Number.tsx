// One number from the vault: how many to-dos or pages fit, or the sum, the
// average or an end of a property of them. Sums can use it by its name.

import "./data.css";

import { memo, useEffect, useMemo, useRef } from "react";

import { measure } from "../../data/groups";
import type { Take } from "../../data/numbers";
import { useQuestion } from "../../data/use-query";
import { figure } from "../../model/sums";
import { num, one, pick } from "../../model/table";
import { useWidget, type PartProps } from "../host";
import { Quiet } from "./live-bits";

/** Why nothing can be worked out: a sum of what? */
export const takeProblem = (take: Take, property: string | null): string | null => (take !== "count" && !property ? `Say which property to take the ${take} of` : null);

export const NumberPart = memo(function NumberPart({ part }: PartProps) {
  const { host, tell } = useWidget();
  const root = useRef<HTMLDivElement>(null);
  const answer = useQuestion(part, host, root);
  const take = (pick(part, "take") as Take | undefined) ?? "count";
  const property = one(part, "property")?.trim() || null;
  const problem = answer.problem ?? takeProblem(take, property);
  const { items } = answer;
  const value = useMemo(() => (items && !problem ? measure(items, take, property) : null), [items, problem, take, property]);
  const { path } = part;
  const known = items !== null;
  useEffect(() => {
    if (known) tell(path, value);
  }, [tell, path, known, value]);
  const why = problem ?? (known && value === null ? `No page here has a number in “${property}”` : null);
  return (
    <div ref={root} className="kasten-w-number" aria-busy={!known || undefined}>
      <span className="kasten-w-figure">{value !== null ? figure(value, { unit: one(part, "unit"), decimals: num(part, "decimals") }) : known ? "–" : "\u00a0"}</span>
      {part.title && <span className="kasten-w-number-title">{part.title}</span>}
      {why && <Quiet>{why}</Quiet>}
    </div>
  );
});
