// Settings for AI agents: how to connect one, and the guardrail limits
// after which its changes wait for review.

import { useEffect, useState } from "react";

import { appInfo, inTauri, mcpBuildWarning, mcpToken } from "../../../../lib/api";
import type { VaultConfig } from "../../../../lib/vault/types";
import { Button } from "../../../../ui/Button";
import { Words } from "../../../../ui/Words";
import { useWorkspace } from "../../store";
import { appServer, BARE, claudeCodeCommand, httpCommand, httpUrl, mcpConfig, tokenPath, urlConfig, type Server } from "./connect";
import { AgentModeSettings } from "./AgentModeSettings";
import { CodingAgents } from "./CodingAgents";
import { ConnectApps } from "./ConnectApps";
import { entryById } from "./index";
import { Group, resetOf, Row } from "./parts";

interface Limit {
  key: string;
  unit: string;
  /** From the stored value to the one shown, and back. */
  show: (value: number) => number;
  store: (value: number) => number;
  /** What a new vault has (kasten-core's config.rs). */
  usual: number;
}

const same = (v: number) => v;

/** The labels and explanations of these are in the index, by `agents.limit.<key>`. */
const LIMITS: Limit[] = [
  { key: "max_removed_fraction", unit: "%", show: (v) => Math.round(v * 100), store: (v) => v / 100, usual: 0.4 },
  { key: "max_notes_per_session_10min", unit: "notes", show: same, store: same, usual: 25 },
  { key: "max_trash_per_session", unit: "notes", show: same, store: same, usual: 5 },
  { key: "max_board_nodes_removed", unit: "cards", show: same, store: same, usual: 10 },
  { key: "max_slides_removed", unit: "slides", show: same, store: same, usual: 3 },
  { key: "max_write_bytes", unit: "KB", show: (v) => Math.round(v / 1024), store: (v) => v * 1024, usual: 204_800 },
  { key: "max_asset_bytes", unit: "MB", show: (v) => Math.round(v / 1048576), store: (v) => v * 1048576, usual: 10 * 1048576 },
  { key: "max_assets_per_session_10min", unit: "pictures", show: same, store: same, usual: 30 },
  { key: "max_asset_bytes_per_session_10min", unit: "MB", show: (v) => Math.round(v / 1048576), store: (v) => v * 1048576, usual: 50 * 1048576 },
];

export function AgentSettings() {
  const client = useWorkspace((s) => s.client);
  const toast = useWorkspace((s) => s.toast);
  const [config, setConfig] = useState<VaultConfig | null>(null);

  // The installed app serves MCP itself; the browser preview shows kasten-mcp.
  const [server, setServer] = useState<Server>(BARE);
  useEffect(() => {
    client?.getConfig().then(setConfig, () => {});
  }, [client]);
  useEffect(() => {
    appInfo().then((info) => info?.exe && setServer(appServer(info.exe)), () => {});
  }, []);
  // The agent that last connected may still be running an older server than this app ships.
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => {
    mcpBuildWarning().then(setStale, () => {});
  }, []);

  const save = async (key: string, value: number) => {
    if (!client || !config || !Number.isFinite(value) || value < 0 || config.guardrails[key] === value) return;
    try {
      // Read again first: the AI providers live in the same file and
      // may have changed since this section loaded it.
      const current = await client.getConfig();
      const next = { ...current, guardrails: { ...current.guardrails, [key]: value } };
      await client.setConfig(next);
      setConfig(next);
      toast("Saved the new limit");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };

  const vault = client?.kind === "preview" ? "~/Notes" : (client?.label ?? "~/Notes");
  const limits = config ? LIMITS.filter((limit) => config.guardrails[limit.key] !== undefined) : [];

  return (
    <>
      <AgentModeSettings />
      {/* Programs are started by the desktop app only. */}
      {inTauri() && (
        <Group title="Coding agents in the chat" sub help="Claude Code and OpenCode, run as the programs you installed and signed in to.">
          <CodingAgents />
        </Group>
      )}
      {inTauri() && (
        <Group title="Connect an app" sub help="Claude Code, Claude Desktop, Cursor, VS Code and Codex, connected to this vault with one click.">
          <ConnectApps />
        </Group>
      )}
      <Group title="Connect by hand" sub help="For an app that is not listed above, or one you would rather set up yourself.">
        {stale && (
          // A node, not a string: a long string goes behind the ?, and this should be read where it is.
          <Row label="KastenFlow server" detail={<span>{stale}</span>}>
            <CopyButton text={claudeCodeCommand(vault, server)} label="Copy the setup line" />
          </Row>
        )}
        <Row id="agents.claude">
          <CopyButton text={claudeCodeCommand(vault, server)} label="Copy command" />
        </Row>
        <Row id="agents.config">
          <CopyButton text={mcpConfig(vault, server)} label="Copy the config" />
        </Row>
        <Row
          id="agents.url"
          help={`Start the server with the command, then connect to ${httpUrl()} with the token as a bearer. It answers this computer only; the token is kept in ${tokenPath(vault)}.`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <CopyButton text={httpCommand(vault, server)} label="Copy the command" />
            <CopyButton text={urlConfig()} label="Copy the URL config" />
            <TokenButton />
          </div>
        </Row>
      </Group>
      {limits.length > 0 && (
        <Group title="Review limits" sub help="Past these, an agent's changes wait for your review, or are refused outright.">
          {limits.map((limit) => (
            <Row key={limit.key} id={`agents.limit.${limit.key}`} {...resetOf(config!.guardrails[limit.key]!, limit.usual, (usual) => save(limit.key, usual))}>
              <label className="flex items-center gap-1.5 text-13 text-muted">
                <input
                  // Drawn again after a reset.
                  key={config!.guardrails[limit.key]}
                  type="number"
                  min={0}
                  aria-label={limitLabel(limit.key)}
                  defaultValue={limit.show(config!.guardrails[limit.key]!)}
                  className="ui-field kasten-set-number"
                  onBlur={(e) => void save(limit.key, limit.store(Number(e.currentTarget.value)))}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
                {limit.unit}
              </label>
            </Row>
          ))}
        </Group>
      )}
    </>
  );
}

/** The name of a limit's field, from its entry in the index. */
const limitLabel = (key: string) => entryById(`agents.limit.${key}`)?.label ?? key;

/** Copies the HTTP server's token, which is never shown. */
function TokenButton() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const { toast } = useWorkspace.getState();
    try {
      const token = await mcpToken();
      if (!token) return toast("The browser preview serves no MCP, so it has no token");
      await navigator.clipboard?.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };
  return (
    <Button size="sm" icon={copied ? "check" : "copy"} onClick={() => void copy()}>
      <Words room="Copy the token">{copied ? "Copied" : "Copy the token"}</Words>
    </Button>
  );
}

/** A button that copies `text` when clicked; the text itself is its tooltip. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      icon={copied ? "check" : "copy"}
      title={`Copy: ${text}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied(true));
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      <Words room={label}>{copied ? "Copied" : label}</Words>
    </Button>
  );
}
