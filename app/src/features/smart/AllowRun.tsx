import { SmartState, type StateAction } from "./SmartState";
import { ALLOW_NOTE, allowLine, CHANGED_LINE, CHANGED_NOTE, ELSEWHERE_LINE, ELSEWHERE_NOTE, UNKNOWN_MAKER_LINE, UNKNOWN_MAKER_NOTE, VAULT_LINE, VAULT_NOTE, WRITTEN_OUTSIDE_NOTE } from "./words";

interface Props {
  /** The agent's client name. */
  madeBy: string;
  /** Nothing says who made the page: History is off, or it was written outside KastenFlow. */
  unknownMaker?: boolean;
  /** The page's files were written as plain files, and History is on. */
  writtenOutside?: boolean;
  /** The code came with a sync, an import or another program. */
  elsewhere?: boolean;
  /** This computer has not been told the vault's smart pages may run. */
  vaultBlocked?: boolean;
  /** A person allowed it, and its code is another now. */
  changed?: boolean;
  onAllow(): void;
  /** Shows the page's code, which runs nothing. */
  onCode?(): void;
  /** Shows the versions of the code, the newest first. */
  onChanges?(): void;
  busy?: boolean;
  /** One sentence when the choice could not be kept. */
  problem?: string | null;
  /** A block inside a page: one line and its buttons. */
  compact?: boolean;
}

type Why = Pick<Props, "madeBy" | "unknownMaker" | "writtenOutside" | "elsewhere" | "vaultBlocked" | "changed">;

function lineOf({ madeBy, unknownMaker, elsewhere, vaultBlocked, changed }: Why): string {
  if (vaultBlocked) return VAULT_LINE;
  if (changed) return CHANGED_LINE;
  if (elsewhere) return ELSEWHERE_LINE;
  return unknownMaker ? UNKNOWN_MAKER_LINE : allowLine(madeBy);
}

function noteOf({ unknownMaker, writtenOutside, elsewhere, vaultBlocked, changed }: Why): string {
  if (vaultBlocked) return `${ALLOW_NOTE} ${VAULT_NOTE}`;
  if (changed) return CHANGED_NOTE;
  if (elsewhere) return `${ALLOW_NOTE} ${ELSEWHERE_NOTE}`;
  if (!unknownMaker) return ALLOW_NOTE;
  return `${ALLOW_NOTE} ${writtenOutside ? WRITTEN_OUTSIDE_NOTE : UNKNOWN_MAKER_NOTE}`;
}

/**
 * "Made by Claude Code" and "Allow to run": shown for a smart page an agent
 * made, that came from elsewhere, or that nobody can vouch for, until a person allows its code, and
 * again when that code is another; and for every page of a vault this
 * computer has not yet been told may run. Nothing of the page has run before.
 */
export function AllowRun({ onAllow, onCode, onChanges, busy = false, problem = null, compact = false, ...why }: Props) {
  const changed = why.changed === true && !why.vaultBlocked;
  const actions: StateAction[] = [
    { label: "Allow to run", main: true, disabled: busy, run: onAllow },
    ...(changed && onChanges ? [{ label: "See what changed", run: onChanges }] : []),
    ...(!changed && onCode ? [{ label: "Look at the code", run: onCode }] : []),
  ];
  return <SmartState className="kasten-smart-allow" compact={compact} label="This page has not run yet" line={<strong>{lineOf(why)}</strong>} note={compact ? undefined : noteOf(why)} actions={actions} problem={problem} />;
}
