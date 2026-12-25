import "./inputs.css";

import { memo } from "react";

import { partFigure } from "../../model/results";
import { one, pick } from "../../model/table";
import { useWidget, type PartProps } from "../host";

/** A value worked out from the others: what it is called and what it is, on one line. */
export const SumPart = memo(function SumPart({ part }: PartProps) {
  const result = useWidget().resultOf(part.path);
  const note = one(part, "note");
  const known = result && "value" in result && result.value !== null;
  const why = result && "problem" in result ? result.problem : known ? null : "There is nothing to work out yet";
  return (
    <div className="kasten-w-sum" data-size={pick(part, "size")}>
      <div className="kasten-w-row">
        {part.title && <span className="kasten-w-label">{part.title}</span>}
        {known ? <span className="kasten-w-sum-value">{partFigure(part, result.value)}</span> : <span className="kasten-w-sum-value is-missing">–</span>}
      </div>
      {why && <p className="kasten-w-small">{why}</p>}
      {note && <p className="kasten-w-small">{note}</p>}
    </div>
  );
});
