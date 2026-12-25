// Where the notes come from, how large the text is, and signing out.

import { useState, useSyncExternalStore } from "react";

import { dayOf } from "../core/dates";
import { dayName } from "../core/vault";
import { sayTrouble } from "../github/errors";
import { checkAccess } from "./access";
import { useApp, useSession, useToday } from "./context";
import { Ask, Button, Icon } from "./parts";
import { SIZES } from "./prefs";
import { Screen, useStatus } from "./Screen";
import { connectTo, leave } from "./world";

export function SettingsScreen() {
  const { session, prefs } = useApp();
  const place = useSession((s) => s.place);
  const sample = useSession((s) => s.sample);
  const sync = useSession((s) => s.sync);
  const notes = useSession((s) => s.vault.notes.length);
  const status = useStatus();
  const today = useToday();
  const size = useSyncExternalStore(prefs.subscribe, prefs.getSize);
  const at = SIZES.findIndex((one) => one >= size - 0.001);
  const busy = sync.phase !== "idle";
  const checked = sync.checked ? `${dayName(dayOf(new Date(sync.checked)), today)} at ${new Date(sync.checked).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "not yet";
  return (
    <Screen route={{ at: "settings" }} title="Settings" className="settings">
      <section className="group">
        <h2 className="group-name">Notes</h2>
        {sample ? (
          <p className="setting-text">These are sample notes. Nothing you do here leaves this page, and it is gone when you close it.</p>
        ) : (
          <dl className="facts">
            <div>
              <dt>Repository</dt>
              <dd>{place && `${place.owner}/${place.name}`}</dd>
            </div>
            <div>
              <dt>Branch</dt>
              <dd>{place?.branch}</dd>
            </div>
            <div>
              <dt>On this device</dt>
              <dd>{notes.toLocaleString("en-GB")} notes</dd>
            </div>
            <div>
              <dt>Last looked</dt>
              <dd>{checked}</dd>
            </div>
          </dl>
        )}
        {status && <p className={`setting-text${status.bad ? " bad" : ""}`}>{status.text}</p>}
        <div className="setting-buttons">
          <Button icon="refresh" disabled={busy && sync.phase !== "waiting"} onClick={() => void session.refresh()}>
            {sync.phase === "waiting" ? "Try now" : busy ? "Looking" : "Look for changes"}
          </Button>
        </div>
      </section>
      {!sample && <Connection />}
      <section className="group">
        <h2 className="group-name" id="size-name">
          Text size
        </h2>
        <div className="size" role="group" aria-labelledby="size-name">
          <Button aria-label="Smaller" disabled={at <= 0} onClick={() => prefs.setSize(SIZES[at - 1]!)}>
            <span className="small-a">A</span>
          </Button>
          <span role="status">{Math.round(size * 100)}%</span>
          <Button aria-label="Larger" disabled={at >= SIZES.length - 1} onClick={() => prefs.setSize(SIZES[at + 1]!)}>
            <span className="large-a">A</span>
          </Button>
        </div>
      </section>
      {sample ? (
        <section className="group">
          <div className="setting-buttons">
            <Button kind="main" onClick={() => leave()}>
              Leave the sample notes
            </Button>
          </div>
        </section>
      ) : (
        <SignOut />
      )}
      <section className="group about">
        <h2 className="group-name">About</h2>
        <p className="setting-text">
          KastenFlow viewer. Your notes go from GitHub straight to this device. There is no server of ours, and nothing is counted or tracked.
        </p>
        <p className="setting-text">
          <a href="./licences.txt" target="_blank" rel="noopener">
            Open source licences
          </a>
        </p>
      </section>
    </Screen>
  );
}

function Connection() {
  const { session } = useApp();
  const place = useSession((s) => s.place);
  const trouble = useSession((s) => s.sync.trouble === "token" || s.sync.trouble === "forbidden" || s.sending === "forbidden" || s.sending === "token");
  const [token, setToken] = useState("");
  /** Null until something is typed: the branch may change by itself. */
  const [typed, setTyped] = useState<string | null>(null);
  const [said, setSaid] = useState<{ about: "token" | "branch"; text: string; good: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!place) return null;
  const branch = typed ?? place.branch;

  const renew = async () => {
    setBusy(true);
    setSaid(null);
    const check = (on: string) => checkAccess({ token, repo: `${place.owner}/${place.name}`, branch: on }, connectTo);
    let found = await check(place.branch);
    // The branch is gone: with a token that works, the session finds the notes by itself.
    if (!found.ok && "branch" in found) found = await check(found.branch);
    if (found.ok) {
      await session.renewToken(found.account.token).catch(() => undefined);
      setToken("");
      setSaid({ about: "token", text: found.warnings[0] ?? "The new token works.", good: found.warnings.length === 0 });
    } else setSaid({ about: "token", text: "why" in found ? found.why : "This token does not open your notes.", good: false });
    setBusy(false);
  };
  const change = async () => {
    const wanted = branch.trim();
    if (!wanted || !session.github) return;
    setBusy(true);
    setSaid(null);
    try {
      if (await session.github.hasBranch(place, wanted)) {
        await session.changeBranch(wanted);
        setTyped(null);
        setSaid({ about: "branch", text: `Reading ${wanted} now.`, good: true });
      } else setSaid({ about: "branch", text: `There is no branch named ${wanted}.`, good: false });
    } catch (error) {
      setSaid({ about: "branch", text: sayTrouble(error), good: false });
    }
    setBusy(false);
  };
  const line = (about: "token" | "branch") =>
    said?.about === about && (
      <span className={said.good ? "field-good" : "field-error"} role="status">
        {said.text}
      </span>
    );
  return (
    <details className="group connection" open={trouble || undefined}>
      <summary className="group-name">Connection</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void renew();
        }}
      >
        <label className="field">
          <span>New token</span>
          <input type="password" value={token} placeholder="github_pat_" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => setToken(event.target.value)} />
        </label>
        {line("token")}
        <Button type="submit" disabled={busy || !token.trim()}>
          Use this token
        </Button>
        <p className="setting-text">Your notes on this device and what waits to be sent stay as they are.</p>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void change();
        }}
      >
        <label className="field">
          <span>Branch</span>
          <input value={branch} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => setTyped(event.target.value)} />
        </label>
        {line("branch")}
        <Button type="submit" disabled={busy || !branch.trim() || branch.trim() === place.branch}>
          Change branch
        </Button>
      </form>
    </details>
  );
}

function SignOut() {
  const { session, prefs, shared } = useApp();
  const waiting = useSession((s) => s.waiting.size);
  const stuck = useSession((s) => [...s.waiting.values()].filter((capture) => capture.stuck).length);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState(false);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ask = async () => {
    setTyped(await prefs.anyTyped());
    // Another tab may have it too, or it came after this one was opened.
    await shared.start();
    setLeft(shared.get().length > 0);
    setAsking(true);
  };
  const go = async () => {
    setAsking(false);
    setBusy(true);
    setFailed(false);
    try {
      await session.signOut();
      leave();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <section className="group">
      <div className="setting-buttons">
        <Button kind="danger" disabled={busy} onClick={() => void ask()}>
          <Icon name="undo" /> {busy ? "Signing out" : "Sign out and forget this device"}
        </Button>
      </div>
      {failed && (
        <p className="field-error" role="alert">
          Not everything could be deleted. Close the other tabs with your notes and try again.
        </p>
      )}
      {asking && (
        <Ask
          title={waiting > 0 ? `${waiting === 1 ? "One capture is" : `${waiting} captures are`} not on GitHub yet` : "Sign out?"}
          yes={waiting > 0 ? "Delete and sign out" : "Sign out"}
          danger
          onYes={() => void go()}
          onNo={() => setAsking(false)}
        >
          {waiting > 0 && (
            <p>
              If you sign out now, {waiting === 1 ? "it is" : "they are"} lost for good. {waiting > stuck && `Connect to the internet and let ${waiting - stuck === 1 ? "it" : "them"} be sent first. `}
              {stuck > 0 && `GitHub does not take ${stuck === waiting ? (stuck === 1 ? "it" : "them") : `${stuck} of them`}: open ${stuck === 1 ? "it" : "each"} under Quick note and copy the text.`}
            </p>
          )}
          {typed && <p>What you have typed under Quick note and not saved is lost too.</p>}
          {left && <p>What another app shared and you have not added is lost too.</p>}
          <p>Your token, the notes on this device and the search index are deleted from it. Your notes on GitHub and on your computer stay as they are.</p>
          <p>The names of notes you opened may stay in your browser's history. You can clear it in the browser.</p>
          <p>If you do not need the token any more, delete it on GitHub as well.</p>
        </Ask>
      )}
    </section>
  );
}
