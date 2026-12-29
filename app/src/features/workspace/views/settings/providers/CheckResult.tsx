// How the last test went, in a line: that it works, with the start of the
// model's answer, or why not and what to do. What the server really said is
// folded under it.

import type { ProviderCheck } from "../../../../chat/types";
import { Details } from "../../../../chat/view/Details";
import { Icon } from "../../../../../ui/Icon";

export function CheckResult({ check, className = "" }: { check: ProviderCheck; className?: string }) {
  return (
    <div className={className}>
      <span role="status" className={`flex items-start gap-1.5 ${check.ok ? "text-success" : "text-danger"}`}>
        <Icon name={check.ok ? "circle-check" : "alert"} className="mt-px size-3.5 shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {check.message}
          {check.ok && check.reply ? ` · “${check.reply}”` : ""}
        </span>
      </span>
      {!check.ok && check.detail && <Details text={check.detail} />}
    </div>
  );
}
