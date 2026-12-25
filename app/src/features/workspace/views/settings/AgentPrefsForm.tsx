// One agent's own settings, opened from its row in Settings → AI agents: the
// program's path, the model and extra arguments. A lazy chunk: it is read only
// when a person opens it. The permission mode is the app's and is shown, not
// offered: every question an agent cannot settle comes back to the chat. A key
// is not typed here; the programs keep their own sign-in.

import { useEffect, useState } from "react";

import { agentPrefs, saveAgentPrefs } from "../../../chat/agents/client";
import type { AgentInfo, AgentPrefs } from "../../../chat/agents/types";
import { Button } from "../../../../ui/Button";
import { useDraft } from "./drafts";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const words = (text: string) => text.split(/\s+/).filter(Boolean);

export default function AgentPrefsForm({ id, label, onSaved }: { id: AgentInfo["id"]; label: string; onSaved?: () => void }) {
  const [saved, setSaved] = useState<AgentPrefs | null>(null);
  const [command, setCommand] = useState("");
  const [model, setModel] = useState("");
  const [extra, setExtra] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useDraft(saved !== null && (command !== saved.command || model !== saved.model || extra !== saved.extraArgs.join(" ")));

  const show = (prefs: AgentPrefs) => {
    setSaved(prefs);
    setCommand(prefs.command);
    setModel(prefs.model);
    setExtra(prefs.extraArgs.join(" "));
  };

  useEffect(() => {
    let live = true;
    agentPrefs().then(
      (all) => live && show(all[id]),
      (err) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const save = async () => {
    setProblem(null);
    setDone(false);
    try {
      const all = await saveAgentPrefs(id, { command: command.trim(), model: model.trim(), extraArgs: words(extra) });
      show(all[id]);
      setDone(true);
      // The program may be somewhere else now: the list of agents and the model picker look again.
      onSaved?.();
    } catch (err) {
      setProblem(message(err));
    }
  };

  return (
    <form
      className="flex flex-col gap-2 px-3 pb-3"
      aria-label={`${label} settings`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-12 text-muted">
        Program path (empty to look for it as usual)
        <input className="ui-field" aria-label={`${label} program path`} value={command} disabled={!saved && !problem} onChange={(e) => setCommand(e.target.value)} placeholder="Found automatically" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1 text-12 text-muted">
        Model (empty for the program's own)
        <input className="ui-field" aria-label={`${label} model`} value={model} disabled={!saved && !problem} onChange={(e) => setModel(e.target.value)} placeholder="The program's own" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1 text-12 text-muted">
        Extra arguments (separated by spaces; only a few options, such as --verbose or --max-turns=8)
        <input className="ui-field" aria-label={`${label} extra arguments`} value={extra} disabled={!saved && !problem} onChange={(e) => setExtra(e.target.value)} spellCheck={false} />
      </label>
      <p className="text-12 text-muted">
        {id === "opencode"
          ? "Permission mode: Ask first, as far as OpenCode lets it. In this mode OpenCode has nobody to ask, so it refuses any tool it is not already allowed to use, and the refused call shows in the chat as a failed tool; nothing comes back for you to allow. Notes change only through KastenFlow's tools, under the agent mode of the open vault."
          : "Permission mode: Ask first. Every question the program cannot settle comes back to the chat for you to allow or deny, and notes change only through KastenFlow's tools, under the agent mode of the open vault."}{" "}
        Keys stay with the program: sign in with it, not here.
      </p>
      <div className="flex items-center gap-2">
        <Button size="sm" icon="check" type="submit" aria-label={`Save ${label} settings`}>
          Save
        </Button>
        {done && (
          <span role="status" className="text-12 text-muted">
            Saved. The next chat with {label} uses it.
          </span>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-12 text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}
