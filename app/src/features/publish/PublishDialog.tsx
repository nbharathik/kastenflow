// "Publish to the web": the page as others will see it on the left, and on
// the right exactly what goes out. What is shown is what is sent. Once it is
// published the same dialog shows its link, what changed since, and the way
// to take it back.

import "./publish.css";

import { useEffect, useState } from "react";

import { openUrl } from "../../lib/api";
import { copyOrSay, said } from "../../lib/said";
import { say } from "../../lib/say";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { useWorkspace } from "../workspace/store";
import { canUpdate, otherPictures, sinceWords, wentWhole } from "./model";
import { addressOf, usePublish, type PublishRequest } from "./request";
import { SignIn } from "./SignIn";
import { goodPlace, SetupAnswer, WhereField } from "./SiteSetup";
import { TakeBack } from "./TakeBack";
import type { SiteLive } from "./types";
import { usePublishing } from "./use-publish";
import { WhatGoesOut } from "./WhatGoesOut";

export default function PublishDialog() {
  const request = usePublish((s) => s.request);
  return request && <Dialog key={request.path} request={request} />;
}

const LIVE: Record<SiteLive["state"], string> = {
  building: "Sent. GitHub is putting it on the web, which takes a minute or so",
  live: "It is on the web",
  failed: "GitHub could not put the pages up",
  unknown: "Sent. The link works in a few minutes",
};

function Dialog({ request }: { request: PublishRequest }) {
  const close = usePublish((s) => s.close);
  const { ready, choices, doing, trouble, setup, live, done, choose, setUp, send, retry, cancelSetup } = usePublishing(request);
  const [picked, setPicked] = useState("");
  const [place, setPlace] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const words = live && done ? (live.state === "failed" && live.said ? `${LIVE.failed}: ${live.said}` : LIVE[live.state]) : "";
  useEffect(() => {
    if (words) say(words);
  }, [words]);

  const item = ready?.item;
  const title = ready?.source.title ?? request.title;
  const heading = item ? `“${title}” is published` : `Publish “${title}”`;

  if (!ready || !choices) {
    return (
      <Modal label={heading} onClose={close} className="kasten-publish">
        <header className="kasten-publish-head">
          <h2>{heading}</h2>
          <Button onClick={close}>Close</Button>
        </header>
        <div className="kasten-publish-wait">{trouble ? <ErrorState title="This cannot be published now" message={trouble.message} onRetry={retry} /> : <Wait label="Making the pages" />}</div>
      </Modal>
    );
  }

  const { build, account, published } = ready;
  const shown = build.pages.some((p) => p.address === picked) ? picked : build.pages[0]!.address;
  const name = place ?? account.suggested;
  const link = item && addressOf(published, item);
  const busy = doing !== null;
  // Another choice than the one that is on the web is a change too. What it brings is marked in the list.
  const other = !!item && (item.listed !== choices.listed || wentWhole(item) !== choices.subpages || item.skip.join("\n") !== choices.skip.join("\n"));
  const pictures = !!item && !other && !item.missing && !item.locked && otherPictures(build.pictures, item);
  const since = item ? sinceWords(item) || (pictures ? "Pictures changed" : "") : "";
  const differs = !!item && (canUpdate(item) || pictures || other);
  const start = () => void (account.site ? send() : setUp((api) => (name.includes("/") ? api.useSite(name.trim()) : api.createSite(name.trim()))));
  const label = doing === "sending" ? "Publishing…" : doing === "setting-up" ? "Setting up…" : item ? "Update" : "Publish";

  return (
    <Modal label={heading} onClose={close} className="kasten-publish">
      <header className="kasten-publish-head">
        <div className="min-w-0 flex-1">
          <h2 className="truncate">{heading}</h2>
          <p className="text-muted">Visible to anyone with the link{account.site && `. Kept in ${account.site.repo}, a ${account.site.public ? "public" : "private"} repository on GitHub`}</p>
        </div>
        {item && link && (
          <>
            <Button icon="link" onClick={() => void copyOrSay(link, "the link").then((ok) => ok && useWorkspace.getState().toast("Copied the link"))}>
              Copy link
            </Button>
            <Button icon="external" onClick={() => void openUrl(link).catch(said("Could not open the page"))}>
              Open
            </Button>
          </>
        )}
      </header>
      <div className="kasten-publish-body" aria-busy={busy}>
        {/* No scripts, no links that leave and an origin of its own: it is only there to be looked at. */}
        <iframe className="kasten-publish-preview" aria-label={`${title}, as others see it`} sandbox="" srcDoc={build.preview(shown)} />
        <div className="kasten-publish-side">
          {setup ? (
            <SetupAnswer setup={setup} busy={busy} onPublic={(repo) => void setUp((api) => api.makePublic(repo))} onAgain={(repo) => void setUp((api) => api.again(repo))} onCancel={cancelSetup} />
          ) : (
            <>
              {!account.signedIn && <SignIn onDone={retry} />}
              <WhatGoesOut ready={ready} choices={choices} shown={shown} busy={busy} onShow={setPicked} onChoose={choose} />
              <section aria-label="Choices" className="kasten-publish-part">
                {ready.source.kind !== "deck" && (
                  <label className="kasten-publish-check">
                    <input type="checkbox" checked={choices.subpages} disabled={busy} onChange={(event) => choose({ subpages: event.target.checked })} />
                    With its sub-pages
                  </label>
                )}
                <label className="kasten-publish-check">
                  <input type="checkbox" checked={choices.listed} disabled={busy} onChange={(event) => choose({ listed: event.target.checked })} />
                  Let search engines find it
                </label>
              </section>
              {account.signedIn && !account.site && <WhereField account={account} value={name} onChange={setPlace} />}
            </>
          )}
          {trouble && (
            <p role="alert" className="text-danger">
              {trouble.message}
            </p>
          )}
        </div>
      </div>
      <footer className="kasten-publish-foot">
        {item && (
          <Button tone="quiet" disabled={busy} onClick={() => setAsking(true)}>
            Take back…
          </Button>
        )}
        <p role="status" className="min-w-0 flex-1 truncate text-muted">
          {words || since || (item && !differs ? "Nothing changed since it was published" : "")}
        </p>
        <Button onClick={close}>{done ? "Done" : "Close"}</Button>
        {!setup && (!done || differs) && (
          <Button tone="primary" disabled={busy || !account.signedIn || (!account.site && !goodPlace(name)) || (!!item && !differs)} onClick={start}>
            {label}
          </Button>
        )}
      </footer>
      {asking && item && <TakeBack item={item} publicly={account.site?.public ?? false} onClose={() => setAsking(false)} onDone={close} />}
    </Modal>
  );
}
