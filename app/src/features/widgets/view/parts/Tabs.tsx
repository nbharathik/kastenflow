import { memo, useId, useState } from "react";

import { Tabs } from "../../../../ui/Tabs";
import { num } from "../../model/table";
import type { PartProps } from "../host";
import { PartView } from "../PartView";
import { Title } from "./Title";

/** Parts one at a time. Which one is open is a matter of looking, so it is never written to the page. All of them stay, for the sums that count on them. */
export const TabsPart = memo(function TabsPart({ part }: PartProps) {
  const ids = useId();
  const last = part.parts.length - 1;
  const [picked, setPicked] = useState(() => Math.round(num(part, "open") ?? 1) - 1);
  const open = Math.min(Math.max(picked, 0), Math.max(last, 0));
  return (
    <div className="kasten-w-tabs">
      <Title text={part.title} />
      {last >= 0 && <Tabs label={part.title || "Tabs"} ids={ids} value={String(open)} tabs={part.parts.map((child, i) => ({ value: String(i), label: child.title || `Tab ${i + 1}` }))} onChange={(value) => setPicked(Number(value))} />}
      {part.parts.map((child, i) => (
        <div key={`${i}:${child.kind}`} role="tabpanel" id={`${ids}-panel-${i}`} aria-labelledby={`${ids}-tab-${i}`} className="kasten-w-panel" hidden={i !== open}>
          <PartView part={child} />
        </div>
      ))}
    </div>
  );
});
