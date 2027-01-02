// A terminal that runs, as the main page lists it: what it is and what it is
// at, since when, and its two buttons: to the right, and its end.

import { memo } from "react";

import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { clock } from "../review/group";
import { runName, type TerminalState } from "./store";

interface Props {
  terminal: TerminalState;
  onBeside(id: string): void;
  onEnd(id: string): void;
}

export const RunningRow = memo(function RunningRow({ terminal, onBeside, onEnd }: Props) {
  const { id, kind, title, safe, since } = terminal;
  const name = runName(kind);
  return (
    <Row
      id={id}
      title={title ? `${name}: ${title}` : name}
      mark={<Icon name={kind === "shell" ? "terminal" : "code"} className="size-4 text-muted" />}
      facts={[...(safe ? [<span key="copy">In a copy</span>] : []), <span key="since" className="kasten-term-since">since {clock(since)}</span>]}
      actions={
        <>
          <IconButton icon="split" size="sm" label={`Open ${name} to the right`} onClick={() => onBeside(id)} />
          <Button size="sm" tone="quiet" aria-label={`End ${name}`} onClick={() => onEnd(id)}>
            End
          </Button>
        </>
      }
    >
      {name}
      {title && <span className="kasten-term-at">{title}</span>}
    </Row>
  );
});
