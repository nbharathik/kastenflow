// The terminal's main page: what runs, in a tab or without one, and below it
// what can be started: Claude Code, Codex or a shell. What is missing says so
// and how to get it.

import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { openUrl } from "../../lib/api";
import { focusIsFree } from "../../lib/focus";
import { copyOrSay, said } from "../../lib/said";
import { say } from "../../lib/say";
import { Button, IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { ErrorState } from "../../ui/States";
import { useListKeys } from "../../ui/useListKeys";
import { useTabId } from "../workspace/pane-context";
import { useVaultStatus } from "../workspace/status";
import { howFrom, useWorkspace, type OpenHow } from "../workspace/store";
import { canStart, launch, openWith, showTerminal, startBeside } from "./actions";
import { terminalBackend } from "./backend";
import { leftToSee } from "./guard/words";
import { useTerminalPrefs } from "./prefs";
import { endRun } from "./registry";
import { RunningRow } from "./RunningRow";
import { isLive, useTerminals } from "./store";
import type { GuardSession, TerminalAgent, TerminalInfo, TerminalKind } from "./types";

const LatelyRows = lazy(() => import("./guard/Lately").then((m) => ({ default: m.LatelyRows })));

interface Props {
  /** The terminal that starts here. */
  id: string;
  /** What ran here before the app was closed. */
  before: TerminalKind | null;
  /** Why it did not start. */
  problem: string | null;
}

const ORDER: readonly TerminalKind[] = ["claude-code", "codex", "shell"];

export function Start({ id, before, problem }: Props) {
  const [info, setInfo] = useState<TerminalInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = useCallback(() => {
    terminalBackend()
      .info()
      .then(
        (found) => {
          setInfo(found);
          setError(null);
        },
        (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
      );
  }, []);
  // Also as the tab is shown again: something may have been installed meanwhile.
  useEffect(read, [read]);
  if (error !== null) return <ErrorState title="Could not look for terminals" message={error} onRetry={read} />;
  return info && <Choices id={id} before={before} problem={problem} info={info} onChanged={read} />;
}

function Choices({ id, before, problem, info, onChanged }: Props & { info: TerminalInfo; onChanged(): void }) {
  const safe = useTerminalPrefs((s) => s.safe);
  const [asked, setAsked] = useState<TerminalKind | null>(before);
  const [inCopy, setInCopy] = useState(safe);
  const agents = ORDER.flatMap((kind) => info.agents.find((agent) => agent.id === kind) ?? []);
  const missing = agents.filter((agent) => agent.id !== "shell" && !agent.found);
  const tab = useTabId();
  const of = useTerminals((s) => s.of);
  const running = useMemo(() => Object.values(of).filter(isLive), [of]);
  const names = running.map((terminal) => terminal.id).join(" ");
  const rows = useMemo<readonly string[]>(() => [...names.split(" ").filter(Boolean), ...ORDER], [names]);

  const begin = (kind: TerminalKind, how: OpenHow = "here") => {
    setAsked(kind);
    if (!canStart(info, kind)) return say(info.history ? `${agents.find((a) => a.id === kind)?.label} is not installed` : "Agents need history");
    const beside = tab !== null && (how === "right" || how === "split");
    void (beside ? startBeside(kind, tab, inCopy) : launch(id, kind, inCopy)).catch(said("Could not start it"));
  };
  const show = useCallback((terminal: string, how?: OpenHow) => tab !== null && showTerminal(terminal, tab, how), [tab]);
  const showBeside = useCallback((terminal: string) => show(terminal, "right"), [show]);
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (row, event) => (ORDER.includes(row as TerminalKind) ? begin(row as TerminalKind, howFrom(event)) : show(row, howFrom(event))),
  });
  useEffect(() => {
    if (keys.state.current === null) keys.goTo(before ?? ORDER[0]!, false);
    if (focusIsFree()) keys.focus();
  }, [keys, before]);

  // How to get the one that was asked for, or the first when there is no agent at all.
  const get = missing.find((agent) => agent.id === asked) ?? (missing.length === agents.length - 1 ? missing[0] : undefined);
  return (
    <div className="kasten-term-start">
      {problem && (
        <p role="alert" className="kasten-term-problem">
          Could not start: {problem}
        </p>
      )}
      <RowList label="Terminals" keys={keys}>
        {running.length > 0 && (
          <Group name="Running">
            {running.map((terminal) => (
              <RunningRow key={terminal.id} terminal={terminal} onBeside={showBeside} onEnd={endRun} />
            ))}
          </Group>
        )}
        <Group name={before ? "Start again" : "Start a terminal"}>
          {agents.map((agent) => {
            const name = agent.id === "shell" ? "Shell" : agent.label;
            return (
              <Row
                key={agent.id}
                id={agent.id}
                title={name}
                mark={<Icon name={agent.id === "shell" ? "terminal" : "code"} className="size-4 text-muted" />}
                facts={agent.id !== "shell" && !agent.found ? "Not installed" : undefined}
                actions={tab !== null && canStart(info, agent.id) ? <IconButton icon="split" size="sm" label={`Start ${name} to the right`} onClick={() => begin(agent.id, "right")} /> : undefined}
              />
            );
          })}
        </Group>
      </RowList>
      {info.history ? (
        missing.length < agents.length - 1 && (
          <label className="kasten-term-safe">
            <input type="checkbox" checked={inCopy} onChange={(event) => setInCopy(event.target.checked)} />
            <span>
              Work in a copy
              <small>An agent’s changes come into your vault only when you bring them in.</small>
            </span>
          </label>
        )
      ) : (
        <NoHistory onChanged={onChanged} />
      )}
      {get && <Get agent={get} />}
      <LeftToSee />
    </div>
  );
}

/** Rows under a name of their own. The list names them for screen readers. */
function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="rowgroup" aria-label={name} className="kasten-term-group">
      <p aria-hidden="true">{name}</p>
      {children}
    </div>
  );
}

/** What an agent left that nobody has seen: the app went while it worked, or its copy waits. */
function LeftToSee() {
  const [sessions, setSessions] = useState<GuardSession[]>([]);
  useEffect(() => {
    let live = true;
    terminalBackend()
      .sessions()
      .then(
        (all) => live && setSessions(leftToSee(all)),
        // Only an offer: Settings and History have them too.
        () => {},
      );
    return () => {
      live = false;
    };
  }, []);
  if (sessions.length === 0) return null;
  return (
    <section className="kasten-term-lately" aria-label="From before">
      <h3>From before</h3>
      <Suspense fallback={null}>
        <LatelyRows sessions={sessions} />
      </Suspense>
    </section>
  );
}

/** Without history nothing an agent does could be taken back. */
function NoHistory({ onChanged }: { onChanged(): void }) {
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    const { client, toast } = useWorkspace.getState();
    setBusy(true);
    try {
      await client?.startHistory();
      void useVaultStatus.getState().refresh();
      toast("History is on: every change is now kept");
      onChanged();
    } catch (err) {
      said("Could not turn on history", turnOn)(err);
    }
    setBusy(false);
  };
  return (
    <div className="kasten-term-note">
      <p>Claude Code and Codex start once history is on, so that you can undo what they change.</p>
      <Button size="sm" disabled={busy} onClick={() => void turnOn()}>
        Turn on history
      </Button>
    </div>
  );
}

function Get({ agent }: { agent: TerminalAgent }) {
  return (
    <section className="kasten-term-get" aria-label={`Get ${agent.label}`}>
      <p>To get {agent.label}, run this once:</p>
      <div className="kasten-term-command">
        <code>{agent.install}</code>
        <IconButton icon="copy" size="sm" label="Copy the command" onClick={() => void copyOrSay(agent.install, "the command").then((did) => did && say("Copied"))} />
      </div>
      <div className="kasten-term-ways">
        <Button size="sm" onClick={() => void openWith(agent.install).catch(said("Could not open a terminal"))}>
          Run it in a terminal
        </Button>
        <Button size="sm" tone="quiet" icon="external" onClick={() => void openUrl(agent.docs).catch(said("Could not open the page"))}>
          Read how
        </Button>
      </div>
    </section>
  );
}
