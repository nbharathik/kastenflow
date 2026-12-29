// Asks for the password of a PDF that has one. It is kept in memory until
// the app is closed, and never written down.

import { useState } from "react";

import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import type { PasswordAsk } from "./use-document";

export function PasswordForm({ ask }: { ask: PasswordAsk }) {
  const [password, setPassword] = useState("");
  return (
    <form
      className="kasten-reader-password"
      onSubmit={(event) => {
        event.preventDefault();
        if (password) ask.give(password);
      }}
    >
      <Icon name="book" className="ui-state-icon size-6" />
      <label htmlFor="pdf-password">This PDF has a password</label>
      <div>
        <input id="pdf-password" className="ui-field" type="password" autoFocus autoComplete="off" value={password} aria-invalid={ask.wrong} aria-describedby={ask.wrong ? "pdf-password-wrong" : undefined} onChange={(event) => setPassword(event.target.value)} />
        <Button type="submit" tone="primary" disabled={!password}>
          Open
        </Button>
      </div>
      {ask.wrong && (
        <p id="pdf-password-wrong" role="alert">
          That is not the password. Try again.
        </p>
      )}
    </form>
  );
}
