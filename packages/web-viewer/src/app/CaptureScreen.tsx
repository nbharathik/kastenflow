// The first screen: a thought, caught before it is gone. It is safe on this
// device before anything else happens.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useApp, useSession, useToday } from "./context";
import { Button, Go, Icon, Row, Segmented } from "./parts";
import { Screen, StatusLine } from "./Screen";

/** Captures made since the page was opened that are still worth a look. */
const RECENT = 6;

export function CaptureScreen({ shown }: { shown: boolean }) {
  const { session, prefs } = useApp();
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(() => prefs.getDraft());
  const [saved, setSaved] = useState("");
  const [failed, setFailed] = useState(false);
  const today = useToday();
  const change = (next: typeof draft) => {
    setDraft(next);
    prefs.setDraft(next);
  };
  // Another app may share something while the page is open.
  useEffect(() => prefs.subscribe(() => setDraft(prefs.getDraft())), [prefs]);
  useEffect(() => {
    if (shown) field.current?.focus({ preventScroll: true });
  }, [shown]);
  // The field grows with its text, so the page scrolls and never the field inside it.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [draft.text]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(""), 2600);
    return () => clearTimeout(timer);
  }, [saved]);

  const save = async () => {
    const text = draft.text;
    if (!text.trim()) return field.current?.focus();
    setFailed(false);
    try {
      await session.capture(text, draft.journal ? today : "");
      // Only now, when it is kept, is the field emptied; what was typed meanwhile stays.
      const left = prefs.getDraft().text;
      const next = { ...prefs.getDraft(), text: left.startsWith(text) ? left.slice(text.length).trimStart() : left };
      change(next);
      prefs.flush();
      setSaved(draft.journal ? "Added to today's journal" : "Kept in your inbox");
      field.current?.focus({ preventScroll: true });
    } catch {
      setFailed(true);
    }
  };

  return (
    <Screen
      route={{ at: "capture" }}
      title="Capture"
      className="capture"
      side={
        <Go to={{ at: "settings" }} className="icon-button" label="Settings">
          <Icon name="settings" />
        </Go>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Segmented
          label="Where it goes"
          options={[
            { value: "inbox", label: "Inbox" },
            { value: "journal", label: "Journal today" },
          ]}
          value={draft.journal ? "journal" : "inbox"}
          onChange={(value) => {
            change({ ...draft, journal: value === "journal" });
            field.current?.focus({ preventScroll: true });
          }}
        />
        <textarea
          ref={field}
          value={draft.text}
          rows={4}
          aria-label={draft.journal ? "A line for today's journal" : "A note for your inbox"}
          placeholder={draft.journal ? "What happened today?" : "What is on your mind?"}
          autoCapitalize="sentences"
          enterKeyHint="enter"
          onChange={(event) => change({ ...draft, text: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void save();
            }
          }}
        />
        <div className="capture-foot">
          <p role="status" className={failed ? "capture-said bad" : "capture-said"}>
            {failed ? "This could not be kept on your device. Copy it before you close the page." : saved}
          </p>
          <Button kind="main" type="submit" disabled={!draft.text.trim()}>
            Save
          </Button>
        </div>
      </form>
      <Waiting />
    </Screen>
  );
}

/** What is still on its way, and what came last. */
function Waiting() {
  const waiting = useSession((s) => s.waiting);
  const sending = useSession((s) => s.sending);
  const vault = useSession((s) => s.vault);
  const recent = vault.notes
    .filter((note) => note.path.startsWith("inbox/web/"))
    .sort((a, b) => (a.path < b.path ? 1 : -1))
    .slice(0, Math.max(RECENT, waiting.size));
  const why =
    sending === "offline"
      ? "No connection. They are sent as soon as there is one."
      : sending === "forbidden"
        ? "Your token may only read. Give it Contents: Read and write on GitHub, or paste a new one in Settings."
        : sending === "token"
          ? "GitHub no longer accepts your token. Paste a new one in Settings."
          : sending === "missing"
            ? "GitHub does not find the branch. Look at it in Settings."
            : sending === "wait"
              ? "GitHub asks to wait a while. They are sent later."
              : sending && sending !== "now"
                ? "GitHub did not take them. They are tried again later."
                : "";
  return (
    <>
      {!(waiting.size > 0 && why) && <StatusLine />}
      {recent.length > 0 && (
        <section className="group">
          <h2 className="group-name">Captured here</h2>
          {waiting.size > 0 && why && <p className="group-why">{why}</p>}
          <ul className="rows">
            {recent.map((note) => (
              <Row
                key={note.path}
                to={{ at: "note", id: note.path }}
                icon={<Icon name={note.journal ? "journal" : "card"} className="soft" />}
                title={note.title}
                side={waiting.has(note.path) ? <span className="waiting">{sending === "now" ? "Sending" : "Waiting to send"}</span> : <Icon name="check" className="soft" />}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
