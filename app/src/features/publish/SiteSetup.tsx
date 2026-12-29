// Where the pages go, the first time: a new private repository, or an empty
// one of the person's own. When GitHub will not show pages from a private one,
// its answer is shown as it is, and what a public one means is said before
// anything is sent.

import { useState } from "react";

import { openUrl } from "../../lib/api";
import { said } from "../../lib/said";
import { Button } from "../../ui/Button";
import { isRepoName, PRIVATE_WORDS, PUBLIC_WORDS } from "./model";
import type { PublishAccount, SiteSetup as Setup } from "./types";

/** The repository's name, or one of the person's own. `value` holds a slash once they name one that is there. */
export function WhereField({ account, value, onChange }: { account: PublishAccount; value: string; onChange(value: string): void }) {
  const [own, setOwn] = useState(false);
  return (
    <section aria-label="Where the pages go" className="kasten-publish-part">
      <h3>Where the pages go</h3>
      <label className="kasten-publish-label">
        {own ? "An empty repository of yours" : "A new private repository"}
        <input className="ui-field w-full" value={value} placeholder={own ? `${account.login ?? "you"}/my-pages` : account.suggested} spellCheck={false} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
      </label>
      <p className="text-muted">{own ? "It has to be empty, and it is never the one your notes are backed up to." : `${PRIVATE_WORDS} If your GitHub account needs a public one, you are asked first.`}</p>
      <button
        type="button"
        className="kasten-publish-link"
        onClick={() => {
          setOwn(!own);
          onChange(own ? account.suggested : `${account.login ?? ""}/`);
        }}
      >
        {own ? "Make a new one instead" : "Use one I have"}
      </button>
    </section>
  );
}

/** Whether what stands in the field can be used. */
export const goodPlace = (value: string): boolean => (value.includes("/") ? isRepoName(value) : /^[\w.-]+$/.test(value.trim()));

interface AnswerProps {
  setup: Exclude<Setup, { result: "ready" }>;
  busy: boolean;
  onPublic(repo: string): void;
  onAgain(repo: string): void;
  onCancel(): void;
}

/** What GitHub answered, and the choice it leaves. */
export function SetupAnswer({ setup, busy, onPublic, onAgain, onCancel }: AnswerProps) {
  if (setup.result === "needsPages") {
    return (
      <section aria-label="Turn the site on" className="kasten-publish-part" role="alert">
        <h3>One step on GitHub</h3>
        <p>This sign-in may not turn pages on. On GitHub, choose “Deploy from a branch”, the branch main and the folder / (root), and save.</p>
        <div className="kasten-publish-buttons">
          <Button onClick={() => void openUrl(setup.url).catch(said("Could not open GitHub's page"))}>Open the page on GitHub</Button>
          <Button tone="primary" disabled={busy} onClick={() => onAgain(setup.repo)}>
            I turned it on
          </Button>
        </div>
      </section>
    );
  }
  return (
    <section aria-label="GitHub needs a public repository" className="kasten-publish-part" role="alert">
      <h3>GitHub needs a public repository for this</h3>
      <p className="text-muted">
        {setup.repo}: “{setup.said}”
      </p>
      <p>{PUBLIC_WORDS}</p>
      <div className="kasten-publish-buttons">
        <Button onClick={onCancel}>Not now</Button>
        <Button tone="primary" disabled={busy} onClick={() => onPublic(setup.repo)}>
          Make it public and publish
        </Button>
      </div>
    </section>
  );
}
