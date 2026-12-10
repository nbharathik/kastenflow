import { Button } from "../../ui/Button";
import { ALLOW_NOTE, allowLine, UNKNOWN_MAKER_LINE, UNKNOWN_MAKER_NOTE, VAULT_LINE, VAULT_NOTE, WRITTEN_OUTSIDE_NOTE } from "./words";

interface Props {
  /** The agent's client name. */
  madeBy: string;
  /** Nothing says who made the page: History is off, or it was written outside KastenFlow. */
  unknownMaker?: boolean;
  /** The page's files were written as plain files, and History is on. */
  writtenOutside?: boolean;
  /** This computer has not been told the vault's smart pages may run. */
  vaultBlocked?: boolean;
  onAllow(): void;
  busy?: boolean;
  /** One sentence when the choice could not be kept. */
  problem?: string | null;
  /** A block inside a page: one line and a button. */
  compact?: boolean;
}

function lineOf({ madeBy, unknownMaker, vaultBlocked }: Pick<Props, "madeBy" | "unknownMaker" | "vaultBlocked">): string {
  if (vaultBlocked) return VAULT_LINE;
  return unknownMaker ? UNKNOWN_MAKER_LINE : allowLine(madeBy);
}

function noteOf({ unknownMaker, writtenOutside, vaultBlocked }: Pick<Props, "unknownMaker" | "writtenOutside" | "vaultBlocked">): string {
  if (vaultBlocked) return `${ALLOW_NOTE} ${VAULT_NOTE}`;
  if (!unknownMaker) return ALLOW_NOTE;
  return `${ALLOW_NOTE} ${writtenOutside ? WRITTEN_OUTSIDE_NOTE : UNKNOWN_MAKER_NOTE}`;
}

/**
 * "Made by Claude Code · Allow to run": shown once for a smart page an agent
 * made, or that nobody can vouch for, until a person allows it; and for every
 * page of a vault this computer has not yet been told may run. Nothing of the
 * page has run before then.
 */
export function AllowRun({ madeBy, unknownMaker = false, writtenOutside = false, vaultBlocked = false, onAllow, busy = false, problem = null, compact = false }: Props) {
  return (
    <div className={`kasten-smart-allow${compact ? " is-compact" : ""}`} role="group" aria-label="This page has not run yet">
      <p className="kasten-smart-allow-line">
        <strong>{lineOf({ madeBy, unknownMaker, vaultBlocked })}</strong>
        <span aria-hidden="true"> · </span>
        <Button tone="primary" size="sm" disabled={busy} onClick={onAllow}>
          Allow to run
        </Button>
      </p>
      {!compact && <p className="kasten-smart-allow-note">{noteOf({ unknownMaker, writtenOutside, vaultBlocked })}</p>}
      {problem && (
        <p role="alert" className="kasten-smart-allow-problem">
          {problem}
        </p>
      )}
    </div>
  );
}
