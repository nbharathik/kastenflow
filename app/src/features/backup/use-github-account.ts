// Who is signed in to GitHub on this computer, and signing in by typing a code
// at GitHub. An ended sign-in is told only by the row that asked for it; every
// row reads the account again.

import { useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { useWorkspace } from "../workspace/store";
import { githubAccount, githubSignInCancel, githubSignInStart, onSignIn, type GitHubAccount, type SignInCode, type SignInEnd } from "./api";
import { message } from "./parts";

/** What an ended sign-in says, when it did not sign in. */
export function signInProblem(end: SignInEnd): string | null {
  switch (end.state) {
    case "signed":
      return null;
    case "expired":
      return "The code ran out before it was typed. Sign in again";
    case "denied":
      return "GitHub sign-in was cancelled";
    case "disabled":
      return "This copy of KastenFlow can't sign in by code. Paste a token instead";
    case "failed":
      return end.message;
  }
}

/** Shared, so signing out in one row shows in the others. */
const useAccount = create<{ account: GitHubAccount | null }>()(() => ({ account: null }));

const reload = (): Promise<void> =>
  githubAccount().then(
    (account) => useAccount.setState({ account }),
    () => {
      // Not known now: what was known stays.
    },
  );

export interface GitHubSignIn {
  /** Null until it is known. */
  account: GitHubAccount | null;
  /** The code to type at GitHub, while a sign-in waits. */
  code: SignInCode | null;
  start(): Promise<void>;
  cancel(): void;
  reload(): Promise<void>;
}

/** `onSigned` runs once a sign-in this row started has gone through. */
export function useGitHubAccount(onSigned?: () => void): GitHubSignIn {
  const account = useAccount((s) => s.account);
  const [code, setCode] = useState<SignInCode | null>(null);
  const waiting = useRef(false);
  const signed = useRef(onSigned);
  useEffect(() => {
    signed.current = onSigned;
  });

  useEffect(() => {
    void reload();
    return onSignIn((end) => {
      setCode(null);
      if (waiting.current) {
        waiting.current = false;
        useWorkspace.getState().toast(signInProblem(end) ?? `Signed in to GitHub as ${end.state === "signed" ? end.login : ""}`);
        if (end.state === "signed") signed.current?.();
      }
      void reload();
    });
  }, []);

  return {
    account,
    code,
    reload,
    async start() {
      try {
        waiting.current = true;
        setCode(await githubSignInStart());
      } catch (err) {
        waiting.current = false;
        useWorkspace.getState().toast(message(err), "failed");
      }
    },
    cancel() {
      waiting.current = false;
      setCode(null);
      void githubSignInCancel();
    },
  };
}
