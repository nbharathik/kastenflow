// "Other ways to sign in": a fine-grained token, or the GitHub command line
// when it is installed and signed in. Both end the same way as the code.

import { useEffect, useState } from "react";

import { openUrl } from "../../../lib/api";
import { Button } from "../../../ui/Button";
import { Disclosure } from "../../../ui/Disclosure";
import { Words } from "../../../ui/Words";
import type { SignedIn } from "../../../lib/vault/backup-types";
import { call, sentence } from "./api";
import { chooseRepo } from "./choose";
import { useBackupWizard } from "./state";
import { signedInAs } from "./use-sign-in";

export function SignInOther({ open }: { open: boolean }) {
  const [cli, setCli] = useState(false);
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    call("github_gh_cli_available").then(
      (found) => live && setCli(found),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const attempt = async (job: () => Promise<SignedIn>) => {
    setBusy(true);
    setProblem(null);
    try {
      const { login, repo: named } = await job();
      signedInAs(login);
      if (!named) return;
      // The token is for this repository: look at it now, and use it when it is a private one.
      const said = await chooseRepo(named);
      if (said) useBackupWizard.getState().patch({ cannotCreate: true, problem: said });
    } catch (err) {
      setProblem(sentence(err));
      setBusy(false);
    }
  };

  return (
    <Disclosure title="Other ways to sign in" defaultOpen={open} key={open ? "open" : "closed"}>
      <form
        className="kasten-wiz-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) void attempt(() => call("github_token_sign_in", { token: token.trim(), repo: repo.trim() || null }));
        }}
      >
        <p className="kasten-wiz-note">
          A token is a password for this one use. GitHub's page opens with the name and the permission filled in; pick the repository there, make the token and paste it here.
        </p>
        <div className="kasten-wiz-row">
          <Button onClick={() => void call("github_token_page").then((url) => openUrl(url), (err) => setProblem(sentence(err)))}>Open GitHub's token page</Button>
        </div>
        <label className="kasten-wiz-label">
          Token
          <input type="password" className="ui-field" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <label className="kasten-wiz-label">
          Repository to use (optional)
          <input className="ui-field" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="you/my-notes" spellCheck={false} />
        </label>
        <div className="kasten-wiz-row">
          <Button type="submit" tone="primary" disabled={busy || !token.trim()}>
            <Words room="Sign in with token">{busy ? "Checking…" : "Sign in with token"}</Words>
          </Button>
          {cli && (
            <Button disabled={busy} onClick={() => void attempt(() => call("github_gh_cli_sign_in"))}>
              Use the GitHub command line
            </Button>
          )}
        </div>
        {problem && (
          <p role="alert" className="kasten-wiz-problem">
            {problem}
          </p>
        )}
      </form>
    </Disclosure>
  );
}
