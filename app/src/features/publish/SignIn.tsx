// Signing in to GitHub from the publish dialog: with a code at GitHub's own
// page, with the GitHub command line, or with a token. It is the same sign-in
// the backup uses.

import "../backup/backup.css";

import { useEffect, useRef, useState } from "react";

import { inTauri, openUrl } from "../../lib/api";
import { copyOrSay, said } from "../../lib/said";
import { Button } from "../../ui/Button";
import { Words } from "../../ui/Words";
import { githubAccount, githubSignInCancel, githubSignInStart, onSignIn, type SignInCode } from "../backup/api";
import { call, sentence } from "../backup/wizard/api";

/** GitHub's page for a token that can make the repository and turn its pages on. */
const TOKEN_PAGE = "https://github.com/settings/personal-access-tokens/new?name=KastenFlow&description=Backs+up+notes+and+publishes+pages&contents=write&pages=write&administration=write&metadata=read";

export function SignIn({ onDone }: { onDone(): void }) {
  const [code, setCode] = useState<SignInCode | null>(null);
  const [canCode, setCanCode] = useState(false);
  const [cli, setCli] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!inTauri()) return;
    let here = true;
    // Without an answer the token is the way that always works, and it is there anyway.
    void githubAccount().then((account) => here && setCanCode(account.canSignIn), () => {});
    void call("github_gh_cli_available").then((found) => here && setCli(found), () => {});
    const stop = onSignIn((end) => {
      setCode(null);
      if (end.state === "signed") done.current();
      else if (end.state === "failed") setProblem(end.message);
      else setProblem(end.state === "expired" ? "The code ran out before it was approved. Ask for a new one" : "GitHub sign-in was cancelled");
    });
    return () => {
      here = false;
      stop();
      // If the cancel does not reach the app the code simply runs out.
      void githubSignInCancel().catch(() => {});
    };
  }, []);

  const attempt = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await job();
      done.current();
    } catch (err) {
      setProblem(sentence(err));
    }
    setBusy(false);
  };
  const withCode = async () => {
    setProblem(null);
    try {
      const asked = await githubSignInStart();
      setCode(asked);
      void copyOrSay(asked.userCode, "the code");
      void openUrl(asked.verificationUri).catch(said("Could not open GitHub's page. Open it yourself and type the code"));
    } catch (err) {
      setProblem(sentence(err));
    }
  };

  return (
    <section aria-label="Sign in to GitHub" className="kasten-publish-part">
      <h3>Sign in to GitHub</h3>
      <p className="text-muted">Published pages go into a repository of your own there. Your notes stay where they are.</p>
      {code ? (
        <>
          <output aria-label="Sign-in code" className="kasten-sign-in-code">
            {code.userCode}
          </output>
          <p role="status">Type this code on GitHub's page. It is already copied.</p>
        </>
      ) : (
        <>
          <div className="kasten-publish-buttons">
            {canCode && (
              <Button tone="primary" autoFocus onClick={() => void withCode()}>
                Sign in with GitHub
              </Button>
            )}
            {cli && (
              <Button disabled={busy} onClick={() => void attempt(() => call("github_gh_cli_sign_in"))}>
                Use the GitHub command line
              </Button>
            )}
          </div>
          <form
            className="kasten-publish-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (token.trim()) void attempt(() => call("github_token_sign_in", { token: token.trim(), repo: null }));
            }}
          >
            <label>
              Or paste a token
              <input type="password" className="ui-field" value={token} autoComplete="off" spellCheck={false} onChange={(event) => setToken(event.target.value)} />
            </label>
            <Button type="submit" disabled={busy || !token.trim()}>
              <Words room="Checking…">{busy ? "Checking…" : "Use it"}</Words>
            </Button>
          </form>
          <button type="button" className="kasten-publish-link" onClick={() => void openUrl(TOKEN_PAGE).catch(said("Could not open GitHub's page"))}>
            Make a token on GitHub
          </button>
        </>
      )}
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
    </section>
  );
}
