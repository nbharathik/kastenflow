// A capture GitHub does not take: why, and three ways on that lose nothing
// by mistake.

import { useState } from "react";

import { sayTrouble, GitHubError } from "../github/errors";
import { useApp, useSession, useToday } from "./context";
import { Ask, Button, Icon } from "./parts";

export function Stuck({ path }: { path: string }) {
  const { session, prefs, nav } = useApp();
  const capture = useSession((s) => s.waiting.get(path));
  const today = useToday();
  const [said, setSaid] = useState("");
  const [asking, setAsking] = useState(false);
  if (!capture?.stuck) return null;
  const { typed, day } = capture;

  const copy = () =>
    navigator.clipboard.writeText(typed).then(
      () => setSaid("Copied"),
      () => setSaid("This browser does not let the page copy. Hold a finger on the text to select it."),
    );
  /** Back into the capture box, where it can be changed and saved anew. It is there before it goes from here. */
  const edit = async () => {
    const draft = prefs.getDraft();
    prefs.setDraft({ text: draft.text.trim() ? `${draft.text.trimEnd()}\n\n${typed}` : typed, journal: day !== "" });
    if (!(await prefs.flush())) return setSaid("This could not be kept on your device. Copy the text instead.");
    prefs.tell();
    nav.tab("capture");
    await session.drop(path);
  };
  return (
    <section className="stuck" aria-label="Not sent">
      <p>
        <Icon name="alert" /> <span>GitHub does not take this note. {capture.stuck === "refused" ? sayTrouble(new GitHubError("refused")) : "It is tried again each time you open the page."}</span>
      </p>
      <div className="stuck-buttons">
        {/* A line for another day would end up in today's journal. */}
        {(!day || day === today) && (
          <Button icon="edit" onClick={() => void edit()}>
            Edit
          </Button>
        )}
        <Button icon="copy" onClick={() => void copy()}>
          Copy
        </Button>
        <Button kind="danger" onClick={() => setAsking(true)}>
          Remove
        </Button>
      </div>
      <p role="status">{said}</p>
      {asking && (
        <Ask
          title="Remove this note?"
          yes="Remove"
          danger
          onNo={() => setAsking(false)}
          onYes={() => {
            setAsking(false);
            nav.tab("capture");
            void session.drop(path);
          }}
        >
          <p>It is only on this device, so it is gone for good.</p>
        </Ask>
      )}
    </section>
  );
}
