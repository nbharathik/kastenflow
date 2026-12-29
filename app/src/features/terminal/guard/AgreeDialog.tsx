// Asked once for each vault, before the first agent starts: what an agent can
// do here, and the files KastenFlow adds for it, to read before they are written.

import "./guard.css";

import { useEffect, useState } from "react";

import { openUrl } from "../../../lib/api";
import { said } from "../../../lib/said";
import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { Wait } from "../../../ui/Wait";
import { count } from "../../review/words";
import { terminalBackend } from "../backend";
import type { GuardFile, TerminalInfo } from "../types";
import { GuardFiles } from "./GuardFiles";

const CAN = [
  "It reads every page in this vault.",
  "It changes pages through KastenFlow's tools. Each change is in History.",
  "If it changes a file past them, you see it here and can take it back.",
  "It can use your computer and the network as you can.",
  "It has its own sign-in, which KastenFlow never sees.",
];

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function AgreeDialog({ onAnswer }: { onAnswer(yes: boolean): void }) {
  const [found, setFound] = useState<{ files: GuardFile[]; info: TerminalInfo } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([terminalBackend().guardPreview(), terminalBackend().info()]).then(
      ([files, info]) => live && setFound({ files, info }),
      (err: unknown) => live && setProblem(message(err)),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await terminalBackend().agree(found?.info.mark);
      onAnswer(true);
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  const { leftOut = 0, protectUrl = null, starts = [] } = found?.info ?? {};

  return (
    <Modal labelledBy="kg-agree-title" describedBy="kg-agree-can" onClose={() => onAnswer(false)} className="ui-dialog w-[min(100%,560px)]">
      <h2 id="kg-agree-title" className="ui-dialog-title">
        Let agents work in this vault?
      </h2>
      <div className="ui-dialog-body">
        <ul id="kg-agree-can" className="kg-can">
          {CAN.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {leftOut > 0 && <p>History does not hold {count(leftOut, "file")} here (too big, or left out). If an agent changes {leftOut === 1 ? "it" : "one"}, it cannot be brought back.</p>}
        {starts.length > 0 && (
          <section aria-labelledby="kg-agree-starts">
            <h3 id="kg-agree-starts" className="kg-agree-files">
              This vault also starts these programs
            </h3>
            <p>They are in the vault's own settings, not KastenFlow's. They run with your rights as soon as an agent starts. Go on only if you know them.</p>
            <ul className="kg-starts" tabIndex={0} aria-labelledby="kg-agree-starts">
              {starts.map((one) => (
                <li key={`${one.path} ${one.setting} ${one.text}`}>
                  <code>{one.text}</code>
                  <span>
                    {one.path}
                    {one.setting && `, ${one.setting}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <h3 className="kg-agree-files">Files it adds to your vault</h3>
        {found ? <GuardFiles files={found.files} writing /> : problem === null && <Wait label="Reading the files" />}
        {problem !== null && (
          <p role="alert" className="kg-files-bad">
            {problem}
          </p>
        )}
        {protectUrl && (
          <p>
            <button type="button" className="kg-link" onClick={() => void openUrl(protectUrl).catch(said("Could not open GitHub"))}>
              Protect the backup at GitHub
            </button>
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={() => onAnswer(false)}>Not now</Button>
        {found ? (
          <Button tone="primary" disabled={busy} onClick={() => void start()}>
            Start
          </Button>
        ) : (
          <Button
            tone="primary"
            disabled={problem === null}
            onClick={() => {
              setProblem(null);
              setAttempt((n) => n + 1);
            }}
          >
            {problem === null ? "Start" : "Try again"}
          </Button>
        )}
      </footer>
    </Modal>
  );
}
