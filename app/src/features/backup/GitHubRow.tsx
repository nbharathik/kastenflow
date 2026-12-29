// Back up to GitHub: sign in by typing a code at GitHub, then Kasten makes a
// private repository for this vault and backs up into it. Signing out
// forgets the token here and offers GitHub's page for taking access back.

import { useState } from "react";

import { openUrl } from "../../lib/api";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { runBackUpNow } from "./back-up-now";
import { githubCreateBackup, githubSignOut } from "./api";
import { BUTTON, FIELD, message, NO_KEYCHAIN, type RowComponent } from "./parts";
import { SignInDialog } from "./SignInDialog";
import { useGitHubAccount } from "./use-github-account";

import "./backup.css";
import { Words } from "../../ui/Words";

export { signInProblem } from "./use-github-account";

/** `below`: the sync card above already offers the sign-in, so only an account that is signed in has a row. */
export function GitHubRow({ Row, below = false }: { Row: RowComponent; below?: boolean }) {
  const remote = useVaultStatus((s) => s.status?.remote ?? null);
  const { account, code, start, cancel, reload } = useGitHubAccount();
  const [typed, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useWorkspace.getState();
  const name = typed ?? account?.suggested ?? "";

  if (!account || (!account.signedIn && (below || !account.canSignIn))) return null;
  const onGitHub = remote?.startsWith("https://github.com/") ?? false;

  const create = async () => {
    setBusy(true);
    try {
      const repo = await githubCreateBackup(name.trim());
      // The repository is made and this vault's now, so what is left is to back up, not to make another.
      if (repo.problem) toast(`Made ${repo.fullName} on GitHub, but the first backup did not go through: ${repo.problem}`, { failed: true, again: () => void runBackUpNow() });
      else toast(`Backed up to ${repo.fullName} on GitHub`, { label: "Open", run: () => void openUrl(repo.htmlUrl) });
    } catch (err) {
      toast(message(err), "failed");
    } finally {
      setBusy(false);
      void useVaultStatus.getState().refresh();
    }
  };
  const signOut = async () => {
    try {
      const revoke = await githubSignOut();
      toast("Signed out of GitHub on this computer", revoke ? { label: "Revoke access", run: () => void openUrl(revoke) } : undefined);
      void reload();
    } catch (err) {
      toast(message(err), "failed");
    }
  };

  return (
    <>
      {!account.signedIn ? (
        <Row label="Back up to GitHub" detail="Sign in, and KastenFlow makes a private repository in your account for this vault.">
          <button type="button" className={BUTTON} onClick={() => void start()}>
            Sign in with GitHub
          </button>
        </Row>
      ) : onGitHub ? (
        <Row label="GitHub" detail={`Signed in as ${account.login ?? "you"}${account.sessionOnly ? `. ${NO_KEYCHAIN}` : ""}`} help={`This vault backs up to ${remote?.replace("https://github.com/", "").replace(/\.git$/, "")}.`}>
          <button type="button" className={BUTTON} onClick={() => void signOut()}>
            Sign out
          </button>
        </Row>
      ) : (
        <Row label="Back up to GitHub" detail={`Signed in as ${account.login ?? "you"}. Make a private repository for this vault and back up into it.`}>
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Repository name" className={`${FIELD} w-[160px]`} />
            <button type="submit" className={BUTTON} disabled={busy || !name.trim()}>
              <Words room="Making…">{busy ? "Making…" : "Create"}</Words>
            </button>
            <button type="button" className={BUTTON} disabled={busy} onClick={() => void signOut()}>
              Sign out
            </button>
          </form>
        </Row>
      )}
      {code && <SignInDialog code={code} onCancel={cancel} />}
    </>
  );
}
