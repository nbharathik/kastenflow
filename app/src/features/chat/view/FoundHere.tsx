// A chat with no AI set up: what is on this computer already and can answer at
// once, each with one button. Asked once each time the empty chat is opened,
// and of this computer only.

import { useEffect, useState } from "react";

import { Button } from "../../../ui/Button";
import { useDelayed } from "../../../ui/useDelayed";
import { Words } from "../../../ui/Words";
import { openChatGptSignIn } from "../actions";
import { useChat } from "../store";
import type { FoundHere as Found } from "../types";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What is found on this computer: null while it is looked for. */
export function useFoundHere(on: boolean): { found: Found[] | null; again: () => void } {
  const [found, setFound] = useState<Found[] | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setFound(null);
    useChat
      .getState()
      .ensure()
      .foundHere()
      // Not being able to look is the same as finding nothing: the way on is "Set up AI".
      .catch((): Found[] => [])
      .then((list) => live && setFound(list));
    return () => {
      live = false;
    };
  }, [on, asked]);
  return { found, again: () => setAsked((n) => n + 1) };
}

/** `label`, or with a number when a provider has that name already. */
export function freeName(label: string, taken: readonly string[]): string {
  let name = label;
  for (let n = 2; taken.includes(name); n++) name = `${label} ${n}`;
  return name;
}

/** Makes `one` what the thread answers with. Rejects with why not. */
async function use(one: Found, thread: string): Promise<void> {
  const chat = useChat.getState();
  if (one.use === "provider") {
    const name = freeName(one.label, (chat.providers ?? []).map((p) => p.name));
    const model = one.models?.[0] ?? "";
    await chat.saveProvider({ name, kind: "openai", baseUrl: one.baseUrl ?? "", model }, null);
    return chat.choose(thread, name, null);
  }
  const agent = one.provider ?? "";
  // An agent installed since the list was read is not known as such yet.
  if (!chat.providers?.some((p) => p.name === agent && p.hasKey)) await chat.loadProviders();
  if (!useChat.getState().providers?.some((p) => p.name === agent && p.hasKey)) throw new Error(`${one.label} was found, but could not be used. Look under AI agents in Settings.`);
  chat.choose(thread, agent, null);
}

function factOf(one: Found): string {
  if (one.use === "chatgpt") return "Codex is installed. Use the same ChatGPT plan here.";
  if (one.use === "agent") return "Installed. Answers with your own account.";
  const models = one.models?.length ?? 0;
  return models === 0 ? "Running, no model yet" : `Running, ${models} ${models === 1 ? "model" : "models"}`;
}

/** How to get a first model, for a server that has none. */
function NoModelYet({ one, again }: { one: Found; again: () => void }) {
  return (
    <p className="kasten-chat-found-hint">
      {one.id === "ollama" ? (
        <>
          Get one with <code>ollama pull &lt;name&gt;</code> in a terminal.
        </>
      ) : (
        `Download one in ${one.label}.`
      )}{" "}
      <Button tone="quiet" size="sm" onClick={again}>
        Look again
      </Button>
    </p>
  );
}

function FoundRow({ one, thread, onUsed, again }: { one: Found; thread: string; onUsed: () => void; again: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const empty = one.use === "provider" && !one.models?.length;
  const name = one.use === "chatgpt" ? "ChatGPT" : one.label;
  const press = async () => {
    if (one.use === "chatgpt") return openChatGptSignIn();
    setBusy(true);
    setProblem(null);
    try {
      await use(one, thread);
      onUsed();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  return (
    <li>
      <span className="kasten-chat-found-name">
        {name}
        <small>{factOf(one)}</small>
      </span>
      {!empty && (
        <Button size="sm" disabled={busy} aria-label={`Use ${name}`} onClick={() => void press()}>
          <Words room="Setting up…">{busy ? "Setting up…" : "Use this"}</Words>
        </Button>
      )}
      {empty && <NoModelYet one={one} again={again} />}
      {problem && (
        <p className="kasten-chat-found-hint text-danger" role="alert">
          {problem}
        </p>
      )}
    </li>
  );
}

interface Props {
  found: Found[] | null;
  /** The chat that gets what is chosen. */
  thread: string;
  onUsed: () => void;
  again: () => void;
}

export function FoundHere({ found, thread, onUsed, again }: Props) {
  // Usually there at once: a line that comes and goes would only flicker.
  const looking = useDelayed(found === null);
  if (looking || !found) {
    return looking ? (
      <p className="kasten-chat-found-looking" role="status">
        Looking for AI on this computer…
      </p>
    ) : null;
  }
  if (found.length === 0) return null;
  return (
    <section className="kasten-chat-found" aria-label="Found on this computer">
      <h3>Found on this computer</h3>
      <ul>
        {found.map((one) => (
          <FoundRow key={one.id} one={one} thread={thread} onUsed={onUsed} again={again} />
        ))}
      </ul>
    </section>
  );
}
