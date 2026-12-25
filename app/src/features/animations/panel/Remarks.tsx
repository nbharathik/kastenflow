// What the check of a program found, in plain words: why it does not run, or what to put right, each with its line.

import type { CheckResult, Remark } from "@kasten-slides/animation";

type Said = Pick<Remark, "message" | "line" | "code">;

function One({ said, failed = false }: { said: Said; failed?: boolean }) {
  return (
    <li className={failed ? "text-danger" : undefined}>
      {said.message}
      {said.line !== null && (
        <code>
          Line {said.line}
          {said.code && `: ${said.code}`}
        </code>
      )}
    </li>
  );
}

export function Remarks({ result }: { result: Pick<CheckResult, "error" | "warnings"> | null }) {
  if (!result) return null;
  const { error, warnings } = result;
  if (!error && warnings.length === 0) return null;
  return (
    <ul className="kasten-animation-remarks" role="status">
      {error && <One said={{ ...error, message: `It does not run. ${error.message}` }} failed />}
      {warnings.map((said, i) => (
        <One key={i} said={said} />
      ))}
    </ul>
  );
}
