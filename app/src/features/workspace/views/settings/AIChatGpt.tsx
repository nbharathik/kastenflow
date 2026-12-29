// Settings → AI providers: "Continue with ChatGPT". The person's ChatGPT plan
// pays for chats, AI writing, brainstorms and suggestions, with no API key.
// Starting opens ChatGPT's own page in the system browser (never in the app);
// the app hears back through an event when the sign-in ends. The browser
// preview shows the button switched off.

import { useEffect, useState } from "react";

import { openUrl } from "../../../../lib/api";
import {
  CHATGPT_USAGE_URL,
  canSignInWithChatGpt,
  chatgptAccount,
  chatgptSignOut,
  type ChatGptAccount,
} from "../../../chat/chatgpt";
import { Button } from "../../../../ui/Button";
import { Words } from "../../../../ui/Words";
import { useChat } from "../../../chat/store";
import type { ChatProvider } from "../../../chat/types";
import { useWorkspace } from "../../store";
import { addChatGptProvider, cancelChatGptSignIn, followChatGptSignIn, startChatGptSignIn, useChatGptPhase } from "./chatgpt-signin";
import { leavesOnEscape, useDraft } from "./drafts";
import { Row } from "./parts";
import { ModelField } from "./providers/ModelField";

const BUTTON = "ui-btn";
const PRIMARY = "ui-btn is-primary";
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function ChatGptSignIn({ providers }: { providers: ChatProvider[] | null }) {
  const desktop = canSignInWithChatGpt();
  const [account, setAccount] = useState<ChatGptAccount | null>(null);
  const phase = useChatGptPhase((s) => s.phase);
  const [busy, setBusy] = useState(false);
  const { toast } = useWorkspace.getState();

  const load = () => chatgptAccount().then(setAccount, () => {});
  useEffect(() => {
    if (desktop) return followChatGptSignIn();
  }, [desktop]);
  // Read when the row shows, and again whenever a sign-in moves on.
  useEffect(() => {
    if (desktop) void load();
  }, [desktop, phase]);

  if (!desktop) {
    return (
      <Row id="ai.chatgpt">
        <div className="flex items-center gap-2">
          <span className="text-12 text-muted">Needs the desktop app</span>
          <Button disabled>Continue with ChatGPT</Button>
        </div>
      </Row>
    );
  }

  const start = async (fixedPort = false) => {
    setBusy(true);
    await startChatGptSignIn(fixedPort);
    setBusy(false);
  };
  const signOut = async () => {
    setBusy(true);
    try {
      const { revoked } = await chatgptSignOut();
      toast(revoked ? "Signed out of ChatGPT" : "Signed out of ChatGPT here. To take KastenFlow's access back, remove it in ChatGPT → Settings.");
    } catch (err) {
      toast(message(err), "failed");
    } finally {
      setBusy(false);
      void load();
    }
  };
  const add = () => {
    setBusy(true);
    addChatGptProvider()
      .catch((err) => toast(message(err), "failed"))
      .finally(() => setBusy(false));
  };

  if (phase.is === "waiting") {
    return (
      <Row id="ai.chatgpt" label="Waiting for ChatGPT" help="Finish signing in in the browser window that opened. Nothing is sent from here until you do." detail={<span role="status">Finish signing in in your browser.</span>}>
        <div className="flex gap-2">
          <Button icon="external" onClick={() => void openUrl(phase.url)}>
            Open the page again
          </Button>
          <button type="button" className={BUTTON} onClick={cancelChatGptSignIn}>
            Cancel
          </button>
        </div>
      </Row>
    );
  }
  if (phase.is === "problem") {
    return (
      <Row id="ai.chatgpt" label="Signing in with ChatGPT did not finish" detail={<span role="alert" className="text-danger">{phase.text}</span>}>
        <div className="flex gap-2">
          {phase.retry && (
            <button type="button" className={BUTTON} disabled={busy} title="For when the browser said the address was not accepted" onClick={() => void start(true)}>
              Try a fixed port
            </button>
          )}
          <button type="button" className={PRIMARY} disabled={busy} onClick={() => void start()}>
            Try again
          </button>
        </div>
      </Row>
    );
  }
  if (!account) return null;
  if (account.reauth) {
    // An older sign-in is kept but not used until it is confirmed once.
    return (
      <Row
        id="ai.chatgpt"
        label="ChatGPT plan"
        help="KastenFlow now checks which account signed in. Sign in once more to confirm it; nothing else changes."
        detail={<span role="status">Sign in with ChatGPT again{account.email ? ` as ${account.email}` : ""} to keep using your plan.</span>}
      >
        <div className="flex gap-2">
          <Button tone="primary" icon="user" disabled={busy} onClick={() => void start()}>
            Sign in again
          </Button>
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </Row>
    );
  }
  // The system keychain could not be read just now: whether there is a sign-in is not known, and it is not forgotten.
  const unreadable = account.keychainError ? (
    <span role="status" className="block text-warning">
      The system keychain could not be read just now, so a sign-in kept on this computer may not show. {account.keychainError}
    </span>
  ) : undefined;
  if (!account.signedIn) {
    return (
      <Row id="ai.chatgpt" detail={unreadable}>
        <div className="flex gap-2">
          {unreadable && (
            <button type="button" className={BUTTON} disabled={busy} onClick={() => void load()}>
              Check again
            </button>
          )}
          <Button tone="primary" icon="user" disabled={busy} onClick={() => void start()}>
            Continue with ChatGPT
          </Button>
        </div>
      </Row>
    );
  }
  const who = `Signed in as ${account.email ?? "your ChatGPT account"}`;
  // What the sign-in's state asks the person to know: it lasts only until KastenFlow quits (the keychain would not keep it),
  // or its identity could not be checked at the last renewal (it works, and is checked again at the next).
  const warning = account.warning ?? (!account.remembered ? "This computer's keychain would not keep the sign-in, so it lasts until KastenFlow quits." : null);
  return (
    <>
      <Row
        id="ai.chatgpt"
        label="ChatGPT plan"
        help="Usage counts against your ChatGPT plan; the limit is in ChatGPT → Settings → Usage."
        detail={
          <>
            {who}
            {warning && <span className="block text-warning">{warning}</span>}
            {unreadable}
          </>
        }
      >
        <div className="flex gap-2">
          <Button icon="external" onClick={() => void openUrl(CHATGPT_USAGE_URL)}>
            Manage usage
          </Button>
          <button type="button" className={BUTTON} disabled={busy} onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </Row>
      {providers && !providers.some((p) => p.kind === "chatgpt") && (
        <Row label="Use ChatGPT in this vault" help="This vault's settings have no ChatGPT provider yet, so chats and AI writing cannot pick it.">
          <button type="button" className={BUTTON} disabled={busy} onClick={add}>
            Add ChatGPT
          </button>
        </Row>
      )}
    </>
  );
}

/** Changing a ChatGPT provider: only its model, from the account's own list. */
export function ChatGptModelForm({ provider, onDone }: { provider: ChatProvider; onDone(): void }) {
  const [model, setModel] = useState(provider.model);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDraft(model !== provider.model);
  const draft = () => ({ name: provider.name, kind: "chatgpt" as const, baseUrl: "", model: model.trim() });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await useChat.getState().saveProvider(draft(), null);
      onDone();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };
  return (
    <form
      aria-label={`Change ${provider.name}`}
      className="flex flex-col gap-3 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={leavesOnEscape(onDone)}
    >
      <ModelField
        value={model}
        onChange={setModel}
        placeholder="The model's ID, from your ChatGPT plan's list"
        autoFocus
        source="chatgpt"
        ready
        list={() => useChat.getState().ensure().listProviderModels(draft(), null)}
      />
      {error && (
        <p role="alert" className="text-13 text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className={PRIMARY} disabled={busy || !model.trim()}>
          <Words room="Saving…">{busy ? "Saving…" : "Save"}</Words>
        </button>
      </div>
    </form>
  );
}
