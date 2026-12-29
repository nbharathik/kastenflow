// The first thing a person sees: what this is, how to make a token, step by
// step, and a way to look round without one.

import { useRef, useState, type ReactNode } from "react";

import type { GitHub, RepoInfo } from "../github/client";
import { checkAccess, type Access } from "./access";
import { Button, Icon } from "./parts";
import type { Account } from "./session";

/** GitHub's own page for a new token, with what it needs filled in where GitHub takes that. */
const NEW_TOKEN = "https://github.com/settings/personal-access-tokens/new?name=KastenFlow%20viewer&description=Read%20my%20notes%20and%20add%20new%20ones&contents=write&expires_in=90";

interface Props {
  connect: (token: string) => GitHub;
  onIn: (account: Account) => Promise<void>;
  onSample: () => void;
}

export function SignIn({ connect, onIn, onSample }: Props) {
  const [step, setStep] = useState<"welcome" | "token">("welcome");
  return (
    <main className="sign-in">
      <img src="./icons/icon.svg" alt="" width={56} height={56} />
      {step === "welcome" ? (
        <>
          <h1>Your notes, on your phone</h1>
          <p>Read what you keep in KastenFlow and catch new thoughts on the go. This page talks to your own private repository on GitHub and to nobody else.</p>
          <Button kind="main" onClick={() => setStep("token")}>
            Connect to GitHub
          </Button>
          <Button onClick={onSample}>Look around with sample notes</Button>
          <p className="whisper">You need KastenFlow on your computer with GitHub sync turned on in its Settings.</p>
        </>
      ) : (
        <TokenForm connect={connect} onIn={onIn} onBack={() => setStep("welcome")} />
      )}
    </main>
  );
}

function TokenForm({ connect, onIn, onBack }: Omit<Props, "onSample"> & { onBack: () => void }) {
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Access | null>(null);
  const [failed, setFailed] = useState("");
  const more = useRef<HTMLDetailsElement>(null);

  const check = async (change: { repo?: string; branch?: string } = {}) => {
    if (busy) return;
    setBusy(true);
    setFailed("");
    const found = await checkAccess({ token, repo: change.repo ?? repo, branch: change.branch ?? branch }, connect);
    setBusy(false);
    setAnswer(found);
    if (found.ok && found.warnings.length === 0) await enter(found.account);
    if (!found.ok && "about" in found && (found.about === "repo" || found.about === "branch") && more.current) more.current.open = true;
  };
  const enter = async (account: Account) => {
    setBusy(true);
    try {
      await onIn(account);
    } catch {
      setFailed("This browser does not let the page keep anything. A private window may be the reason.");
      setBusy(false);
    }
  };
  const problem = (about: string) => (answer && !answer.ok && "about" in answer && answer.about === about ? answer.why : "");

  return (
    <>
      <h1>Connect to GitHub</h1>
      <p>
        A token is a password for one thing only. This one opens your notes repository and nothing else, and you can take it back on GitHub at any time.
      </p>
      <ol className="steps">
        <li>
          <a className="button plain" href={NEW_TOKEN} target="_blank" rel="noopener noreferrer">
            Open GitHub&apos;s token page <Icon name="external" />
          </a>
        </li>
        <Step>
          Under <b>Expiration</b>, choose how long it works. GitHub offers up to a year. After that you make a new one.
        </Step>
        <Step>
          Under <b>Repository access</b>, choose <b>Only select repositories</b>, and pick the one with your notes.
        </Step>
        <Step>
          Under <b>Permissions</b>, set <b>Contents</b> to <b>Read and write</b>. Leave everything else as it is.
        </Step>
        <Step>
          Choose <b>Generate token</b>, and copy it. GitHub shows it only once.
        </Step>
        <Step>Come back here and paste it.</Step>
      </ol>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void check();
        }}
      >
        <label className="field">
          <span>Token</span>
          <input
            // A password field: it is not shown, and keyboards learn nothing from it.
            type="password"
            value={token}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="github_pat_"
            aria-invalid={problem("token") !== "" || undefined}
            aria-describedby={problem("token") ? "token-problem" : undefined}
            onChange={(event) => {
              setToken(event.target.value);
              setAnswer(null);
            }}
          />
          {problem("token") && (
            <span className="field-error" id="token-problem" role="alert">
              {problem("token")}
            </span>
          )}
        </label>
        <details ref={more} className="more-fields">
          <summary>Advanced</summary>
          <label className="field">
            <span>Repository</span>
            <input value={repo} placeholder="Found from the token" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} onChange={(event) => setRepo(event.target.value)} />
            {problem("repo") && <span className="field-error" role="alert">{problem("repo")}</span>}
          </label>
          <label className="field">
            <span>Branch</span>
            <input value={branch} placeholder="Found by itself" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} onChange={(event) => setBranch(event.target.value)} />
            {problem("branch") && <span className="field-error" role="alert">{problem("branch")}</span>}
          </label>
        </details>
        {answer && !answer.ok && "choose" in answer && <Choose repos={answer.choose} onChoose={(one) => (setRepo(one), void check({ repo: one }))} />}
        {problem("notes") && (
          <p className="notice" role="alert">
            {problem("notes")}
          </p>
        )}
        {answer && !answer.ok && "branch" in answer && (
          <div className="notice" role="alert">
            <p>{answer.why}</p>
            <Button
              onClick={() => {
                setBranch(answer.branch);
                void check({ branch: answer.branch });
              }}
            >
              Read the branch {answer.branch} instead
            </Button>
          </div>
        )}
        {answer?.ok && answer.warnings.length > 0 && (
          <div className="notice" role="alert">
            {answer.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
            <Button onClick={() => void enter(answer.account)}>Go on anyway</Button>
          </div>
        )}
        {failed && <p className="field-error" role="alert">{failed}</p>}
        <Button kind="main" type="submit" disabled={busy || !token.trim()}>
          {busy ? "Checking" : "Connect"}
        </Button>
        <Button kind="quiet" onClick={onBack}>
          Back
        </Button>
      </form>
      <p className="whisper">The token stays on this device. It is sent only to GitHub, and Sign out deletes it. Do not connect on a device you share with others.</p>
    </>
  );
}

const Step = ({ children }: { children: ReactNode }) => (
  <li>
    <span>{children}</span>
  </li>
);

function Choose({ repos, onChoose }: { repos: RepoInfo[]; onChoose: (repo: string) => void }) {
  return (
    <fieldset className="notice">
      <legend>Which one holds your notes?</legend>
      {repos.map((repo) => {
        const name = `${repo.owner}/${repo.name}`;
        return (
          <Button key={name} onClick={() => onChoose(name)}>
            {name}
          </Button>
        );
      })}
    </fieldset>
  );
}
