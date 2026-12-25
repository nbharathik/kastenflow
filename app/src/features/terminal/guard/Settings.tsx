// Settings for agents in the terminal: the files KastenFlow keeps for them,
// what protects the vault and how that stands, and the sessions of late.

import "./guard.css";

import { useCallback, useEffect, useState } from "react";

import { openUrl } from "../../../lib/api";
import { said } from "../../../lib/said";
import { Button } from "../../../ui/Button";
import { openWizard } from "../../backup/open-wizard";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { Extra, Group, Note, Row } from "../../workspace/views/settings/parts";
import { terminalBackend } from "../backend";
import type { GuardFile, GuardSession, TerminalInfo } from "../types";
import { GuardFiles } from "./GuardFiles";
import { LatelyRows } from "./Lately";
import { FILE_STATE } from "./words";

interface Found {
  info: TerminalInfo;
  files: GuardFile[];
  sessions: GuardSession[];
}

const isRules = (file: GuardFile) => file.path.endsWith(".md");

/** How several files stand together: as the worst of them. */
function together(files: readonly GuardFile[]): string {
  const state = (["unreadable", "missing", "outdated"] as const).find((one) => files.some((f) => f.state === one)) ?? "ready";
  return FILE_STATE[state];
}

export function GuardSettings() {
  const [found, setFound] = useState<Found | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [showing, setShowing] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    try {
      const app = terminalBackend();
      const [info, files, sessions] = await Promise.all([app.info(), app.guardPreview(), app.sessions()]);
      setFound({ info, files, sessions });
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => void read(), [read]);

  const write = async () => {
    await terminalBackend().agree();
    await Promise.all([read(), reloadLists()]);
    return true;
  };
  const takeOut = async () => {
    await terminalBackend().guardRemove();
    await Promise.all([read(), reloadLists()]);
    return true;
  };
  const { toast } = useWorkspace.getState();
  const act = async (run: () => Promise<unknown>, done: () => void, what: string) => {
    setBusy(true);
    await run().then(done, said(what));
    setBusy(false);
  };

  if (problem !== null) return <Note tone="danger">Could not read how agents are held: {problem}</Note>;
  // The rows stand from the start, so that a search finds them and nothing jumps when they are filled in.
  const info = found?.info ?? null;
  const files = found?.files ?? [];
  const sessions = found?.sessions ?? [];
  const stand = (some: readonly GuardFile[]) => (found ? together(some) : "Looking…");
  const there = files.some((f) => f.state === "ready" || f.state === "outdated");
  const whole = !found || files.every((f) => f.state === "ready");
  return (
    <>
      <Group title="Files for agents" sub help="The rules and settings Claude Code and Codex read when they start in this vault. They are left out of your lists and of search.">
        <Row id="terminal.files" detail={stand(files)}>
          <Button size="sm" disabled={!found} aria-expanded={showing} onClick={() => setShowing((was) => !was)}>
            {showing ? "Hide" : "Show"}
          </Button>
          <Button size="sm" disabled={busy || whole} onClick={() => void act(write, () => toast("The files for agents are written"), "Could not write the files for agents")}>
            {there ? "Write again" : "Write them"}
          </Button>
          <Button
            size="sm"
            disabled={busy || !there}
            onClick={() => void act(takeOut, () => toast("Took the files for agents out", { label: "Undo", run: write, again: takeOut }), "Could not take the files for agents out")}
          >
            Take them out
          </Button>
        </Row>
        {showing && (
          <Extra>
            <GuardFiles files={files} />
          </Extra>
        )}
      </Group>

      <Group title="What protects your vault" sub>
        <Row id="terminal.rules" detail={stand(files.filter(isRules))} />
        <Row id="terminal.limits" detail={stand(files.filter((f) => !isRules(f)))} />
        <Row
          id="terminal.watch"
          detail={!info ? "Looking…" : info.history ? "On while an agent runs" : "Off: this vault keeps no history, so no agent starts"}
        />
        {info?.protectUrl ? (
          <Row id="terminal.github" detail={<>Add a branch rule that blocks force pushes and deletions. KastenFlow cannot see whether it is on.</>}>
            <Button size="sm" icon="external" onClick={() => void openUrl(info.protectUrl!).catch(said("Could not open GitHub"))}>
              Open GitHub
            </Button>
          </Row>
        ) : (
          <Row id="terminal.github" detail="A backup there is out of reach of a mistake on this computer.">
            <Button size="sm" onClick={() => void openWizard()}>
              Set up a backup
            </Button>
          </Row>
        )}
        <div className="kg-honest">
          <p>What goes through KastenFlow is checked first, and what History holds can be brought back.</p>
          <p>
            An agent runs with your rights on this computer, so KastenFlow cannot stop what it does outside the vault
            {info && info.leftOut > 0 ? `, nor bring back the ${info.leftOut === 1 ? "file" : `${info.leftOut} files`} History does not hold` : ", nor bring back a file History does not hold"}.
          </p>
        </div>
      </Group>

      {sessions.length > 0 && (
        <Group title="Lately" sub>
          <LatelyRows sessions={sessions} />
        </Group>
      )}
    </>
  );
}
