// Settings → AI agents → Coding agents in the chat: Claude Code and OpenCode, the
// programs the person already installed and signed in to. KastenFlow starts
// them for a chat; it holds no key for them and signs in to nothing. A missing
// one gets the commands that install it, and "Test" asks the program itself
// for its version and whether it is signed in.

import { useEffect, useState } from "react";

import { FoldBox } from "../../../../lib/FoldBox";
import { lazyNow } from "../../../../lib/lazy-now";
import { Button } from "../../../../ui/Button";
import { Wait } from "../../../../ui/Wait";
import { Words } from "../../../../ui/Words";
import { listAgents, testAgent } from "../../../chat/agents/client";
import type { AgentCheck, AgentInfo } from "../../../chat/agents/types";
import { useChat } from "../../../chat/store";
import { Block, Row } from "./parts";

// Its own chunk: the app's first load does not carry the form.
const AgentPrefsForm = lazyNow(() => import("./AgentPrefsForm").then((m) => m.default));

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function CodingAgents() {
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, AgentCheck | "busy">>({});
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let live = true;
    listAgents().then(
      (list) => live && setAgents(list),
      (err) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, []);

  // After a program path is saved: where the program is changed, so "Test connection" and the chat's model picker read it again.
  const refresh = () => {
    setProblem(null);
    listAgents().then(
      (list) => setAgents(list),
      (err) => setProblem(message(err)),
    );
    void useChat.getState().loadProviders();
  };

  const test = async (agent: AgentInfo) => {
    setChecks((c) => ({ ...c, [agent.id]: "busy" }));
    try {
      const result = await testAgent(agent.id);
      setChecks((c) => ({ ...c, [agent.id]: result }));
    } catch (err) {
      setChecks((c) => ({ ...c, [agent.id]: { ok: false, version: null, signedIn: null, message: message(err) } }));
    }
  };

  return (
    <Block id="agents.cli">
      {problem && (
        <Row label="The agents could not be looked for" detail={problem}>
          <Button size="sm" onClick={refresh}>
            Try again
          </Button>
        </Row>
      )}
      {agents === null && !problem && <Row label="Looking for the agents…">{null}</Row>}
      {agents?.map((agent) => {
        const check = checks[agent.id];
        const detail = agent.found ? [agent.version ?? "Installed", agent.path].filter(Boolean).join(" · ") : "Not found on this computer";
        return (
          <FoldBox key={agent.id} open={opened[agent.id] === true} data-agent={agent.id}>
            <Row label={agent.label} detail={detail}>
              <div className="flex gap-1.5">
                <Button size="sm" icon="settings" aria-expanded={opened[agent.id] === true} onClick={() => setOpened((o) => ({ ...o, [agent.id]: !o[agent.id] }))} aria-label={`Settings for ${agent.label}`}>
                  Settings
                </Button>
                <Button size="sm" icon="check" disabled={!agent.found || check === "busy"} onClick={() => void test(agent)} aria-label={`Test ${agent.label}`}>
                  <Words room="Test connection">{check === "busy" ? "Testing…" : "Test connection"}</Words>
                </Button>
              </div>
            </Row>
            {opened[agent.id] && (
              <AgentPrefsForm waiting={<Wait label="Opening the settings" />} id={agent.id} label={agent.label} onSaved={refresh} />
            )}
            {!agent.found && (
              <p className="px-3 pb-2 text-12 text-muted" role="note">
                {agent.install} {agent.signIn}
              </p>
            )}
            {check && check !== "busy" && (
              <p className="px-3 pb-2 text-12 text-muted" role="status" data-ok={check.ok}>
                {check.message}
              </p>
            )}
          </FoldBox>
        );
      })}
    </Block>
  );
}
