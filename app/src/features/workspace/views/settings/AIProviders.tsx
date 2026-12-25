// Settings → AI providers: what answers chats: a
// service with a key, a server on this computer or another, or the person's
// ChatGPT plan, each with the model new chats start with. Keys are kept in the system keychain by the backend; the window never
// sees them again. ChatGPT takes no key: it signs in (AIChatGpt.tsx).

import "../../../pages/editor/styles/tokens.css";
import "../../../chat/view/found.css";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useChat } from "../../../chat/store";
import { isKeyed, type ChatProvider, type ProviderCheck } from "../../../chat/types";
import { FoundHere, useFoundHere } from "../../../chat/view/FoundHere";
import { Button, IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { focusIsLost, giveFocus } from "../../../../ui/place";
import { Words } from "../../../../ui/Words";
import { AgentLimits } from "./AgentLimits";
import { ChatGptModelForm, ChatGptSignIn } from "./AIChatGpt";
import { ChatPanelSettings } from "./ChatPanelSettings";
import { leavesOnEscape } from "./drafts";
import { rowDomId } from "./index";
import { leave } from "./leaving";
import { Block, Group, Row } from "./parts";
import { ProviderForm } from "./ProviderForm";
import { CheckResult } from "./providers/CheckResult";
import { providerLine } from "./providers/where";

const BUTTON = "ui-btn";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** `editing` while the form for a new provider is open. */
const NEW = "\u0000new";

/** Once a form or a question closes, the keyboard goes back to the button that opened it, or to "Add an AI" when that went with
 * its row. `open` is what is open; the answer notes which button that was. */
function useWayBack(open: string | null): (button: string) => void {
  const button = useRef("");
  useLayoutEffect(() => {
    if (open !== null || !button.current) return;
    const all = [...(document.getElementById(rowDomId("ai.providers"))?.querySelectorAll<HTMLElement>("[data-opens]") ?? [])];
    if (focusIsLost()) giveFocus(all.find((one) => one.dataset.opens === button.current) ?? all.at(-1));
    button.current = "";
  }, [open]);
  return (name) => void (button.current = name);
}

export function AIProviders() {
  const everything = useChat((s) => s.providers);
  // The coding agents are set up under Agents, not here.
  const providers = useMemo(() => everything?.filter((p) => p.kind !== "cli") ?? null, [everything]);
  const problem = useChat((s) => s.providersError);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const cameFrom = useWayBack(editing ?? removing);

  useEffect(() => {
    void useChat.getState().loadProviders();
  }, []);

  /** One form at a time: what is typed in the one open now is asked about before another takes its place. */
  const edit = (name: string, opener: string) => {
    const open = () => {
      cameFrom(opener);
      setRemoving(null);
      setEditing(name);
    };
    if (editing === null) open();
    else leave(open);
  };

  // With nothing set up, a server that runs here already is offered. Asked when this opens, never behind the person's back.
  const none = providers?.length === 0;
  const { found, again } = useFoundHere(none);
  // The agents have their own group, and the ChatGPT plan its row below.
  const servers = useMemo(() => found?.filter((one) => one.use === "provider") ?? null, [found]);

  const names = providers?.map((p) => p.name) ?? [];
  return (
    <>
      <Group title="AI providers" sub>
        <Block id="ai.providers">
          {problem && (
            <Row label="The providers could not be read" detail={problem}>
              <Button size="sm" onClick={() => void useChat.getState().loadProviders()}>
                Try again
              </Button>
            </Row>
          )}
          {providers === null && !problem && <Row label="Reading the providers…">{null}</Row>}
          {none && editing !== NEW && (
            <>
              <Row label="No AI is set up yet">{null}</Row>
              {/* No chat is open here: new chats start with what is chosen. */}
              <div className="kasten-set-found">
                <FoundHere found={servers} thread="" again={again} onUsed={() => {}} />
              </div>
            </>
          )}
          {providers?.map((provider) =>
            editing === provider.name ? (
              isKeyed(provider) ? (
                <ProviderForm key={provider.name} provider={provider} taken={names} onDone={() => setEditing(null)} />
              ) : (
                <ChatGptModelForm key={provider.name} provider={provider} onDone={() => setEditing(null)} />
              )
            ) : (
              <ProviderRow
                key={provider.name}
                provider={provider}
                removing={removing === provider.name}
                onEdit={() => edit(provider.name, `change ${provider.name}`)}
                onRemove={(on) => {
                  if (on) cameFrom(`remove ${provider.name}`);
                  setRemoving(on ? provider.name : null);
                }}
              />
            ),
          )}
          {editing === NEW ? (
            <ProviderForm provider={null} taken={names} onDone={() => setEditing(null)} />
          ) : (
            <div className="kasten-set-foot">
              <Button size="sm" tone={none ? "primary" : "secondary"} icon="plus" data-opens="add" disabled={providers === null} onClick={() => edit(NEW, "add")}>
                Add an AI
              </Button>
            </div>
          )}
        </Block>
        <ChatGptSignIn providers={providers} />
      </Group>
      <ChatPanelSettings />
      <AgentLimits />
    </>
  );
}

function ProviderRow({ provider, removing, onEdit, onRemove }: { provider: ChatProvider; removing: boolean; onEdit(): void; onRemove(on: boolean): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<ProviderCheck | null>(null);
  const test = async () => {
    setChecking(true);
    setCheck(null);
    try {
      setCheck(await useChat.getState().ensure().testProvider(provider.name));
    } catch (err) {
      setCheck({ ok: false, model: provider.model, millis: 0, reply: "", message: message(err) });
    } finally {
      setChecking(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await useChat.getState().removeProvider(provider.name);
      // Else a provider added later under this name would open with the question.
      onRemove(false);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await useChat.getState().confirmProvider(provider.name);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const chatgpt = provider.kind === "chatgpt";
  const detail = chatgpt
    ? `ChatGPT plan · ${provider.model} · ${provider.hasKey ? "Signed in with ChatGPT" : "Not signed in: use the ChatGPT sign-in below"}`
    : isKeyed(provider)
      ? providerLine(provider)
      : provider.model;
  if (removing) {
    return (
      <div role="alertdialog" aria-label={`Remove ${provider.name}?`} className="kasten-set-ask" onKeyDown={leavesOnEscape(() => onRemove(false))}>
        <div className="min-w-0 flex-1">
          <div className="text-14 font-medium">Remove “{provider.name}”?</div>
          <div className="mt-0.5 text-13 text-muted">
            {error ?? (chatgpt ? "Chats using it pick another provider. You stay signed in with ChatGPT until you sign out." : "Its key is deleted from this computer's keychain too. Chats using it pick another provider.")}
          </div>
        </div>
        {/* It has the focus, as in every question: a key pressed too soon must not cost the stored key. */}
        <button type="button" autoFocus className={BUTTON} onClick={() => onRemove(false)}>
          Cancel
        </button>
        <button type="button" className="ui-btn is-danger is-sm" disabled={busy} onClick={() => void remove()}>
          <Words room="Removing…">{busy ? "Removing…" : "Remove"}</Words>
        </button>
      </div>
    );
  }
  // A vault someone shared can name any server; notes go there only once
  // confirmed on this computer.
  const asking = provider.confirmed ? null : error ?? `This vault's settings send chats to this provider. Nothing goes to ${provider.baseUrl} from this computer until you confirm it.`;
  return (
    <Row label={provider.name} help={chatgpt ? undefined : `Address: ${provider.baseUrl}`} detail={<ProviderDetail detail={detail} check={check} checking={checking} asking={asking} />}>
      <div className="flex items-center gap-1.5">
        {!provider.confirmed && (
          <Button size="sm" tone="primary" aria-label={`Confirm ${provider.name}`} disabled={busy} onClick={() => void confirm()}>
            Confirm
          </Button>
        )}
        <Button size="sm" icon="zap" aria-label={`Test ${provider.name}`} disabled={checking} onClick={() => void test()}>
          <Words room="Testing…">{checking ? "Testing…" : "Test"}</Words>
        </Button>
        <IconButton icon="edit" data-opens={`change ${provider.name}`} label={`Change ${provider.name}`} onClick={onEdit} />
        <IconButton icon="trash" data-opens={`remove ${provider.name}`} label={`Remove ${provider.name}`} onClick={() => onRemove(true)} />
      </div>
    </Row>
  );
}

/** The provider's settings, whether its address waits to be confirmed,
 * and the last test's outcome under them. */
function ProviderDetail({ detail, check, checking, asking }: { detail: string; check: ProviderCheck | null; checking: boolean; asking: string | null }) {
  return (
    <>
      <span className="block [overflow-wrap:anywhere]">{detail}</span>
      {asking && (
        <span className="mt-1 flex items-start gap-1.5 text-warning">
          <Icon name="alert" className="mt-px size-3.5 shrink-0" />
          <span>{asking}</span>
        </span>
      )}
      {checking && <span className="mt-1 block text-muted">Asking the model for one word…</span>}
      {check && <CheckResult check={check} className="mt-1" />}
    </>
  );
}
