// The dev-only page of the smart pages (`?design=smart`): every starter as a
// block between two paragraphs or as a page of its own, with sample notes or
// none, and every state a block can be in. What is chosen is in the address,
// so a picture of one of them can be taken: `show`, `state`, `as=page`,
// `notes=none`, `theme=dark`.

import "./smart-design.css";

import { useEffect, useMemo, useState } from "react";

import { SmartBlock } from "../../../features/smart/SmartBlock";
import { SmartPage } from "../../../features/smart/SmartPage";
import type { SmartSide } from "../../../features/smart/use-smart-side";
import { DesignBackend, type StateId } from "./design-backend";
import { STARTERS } from "./starter-files";

const STATES: { id: StateId; name: string }[] = [
  { id: "loading", name: "Loading" },
  { id: "maker", name: "Waits for Allow to run" },
  { id: "changed", name: "Its code changed" },
  { id: "vault", name: "The vault is not allowed yet" },
  { id: "off", name: "Smart pages are off" },
  { id: "no-view", name: "Has no view" },
  { id: "unread", name: "Could not be read" },
  { id: "refused", name: "Could not be started" },
  { id: "unfinished", name: "Did not finish last time" },
  { id: "loop", name: "Starts over and over" },
  { id: "errors", name: "Reported errors" },
];

const asked = new URLSearchParams(location.search);

export function SmartDesignPage() {
  const [starter, setStarter] = useState(STARTERS.includes(asked.get("show") ?? "") ? asked.get("show")! : (STARTERS[0] ?? ""));
  const [state, setState] = useState<StateId | "all" | "many">((asked.get("state") as StateId | "all" | "many" | null) ?? "running");
  const [page, setPage] = useState(asked.get("as") === "page");
  const [notes, setNotes] = useState(asked.get("notes") !== "none");
  const [dark, setDark] = useState(asked.has("theme") ? asked.get("theme") === "dark" : document.documentElement.dataset.theme === "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const query = new URLSearchParams({ design: "smart", show: starter, state, as: page ? "page" : "block", notes: notes ? "some" : "none", theme: dark ? "dark" : "light" });
    history.replaceState(null, "", `?${query}`);
  }, [starter, state, page, notes, dark]);

  const shown = state === "all" ? STATES.map((one) => one.id) : state === "many" ? Array.from({ length: 6 }, () => "running" as const) : [state];
  return (
    <div className="smart-design">
      <nav aria-label="Starters and states">
        <a href="?design">Design system</a>
        <h2>Starters</h2>
        {STARTERS.map((id) => (
          <button key={id} type="button" className="ui-row" aria-current={(id === starter && state === "running") || undefined} onClick={() => (setStarter(id), setState("running"))}>
            {id}
          </button>
        ))}
        <h2>States</h2>
        {[{ id: "all" as const, name: "All of them" }, ...STATES, { id: "slow" as const, name: "Never finishes (freezes for 30 s)" }, { id: "many" as const, name: "Six in one page" }].map(({ id, name }) => (
          <button key={id} type="button" className="ui-row" aria-current={id === state || undefined} onClick={() => setState(id)}>
            {name}
          </button>
        ))}
      </nav>
      <main data-page={page || undefined}>
        <div className="smart-design-bar">
          <label>
            <input type="checkbox" checked={dark} onChange={(event) => setDark(event.target.checked)} /> Dark
          </label>
          <label>
            <input type="checkbox" checked={notes} onChange={(event) => setNotes(event.target.checked)} /> Sample notes
          </label>
          <label>
            <input type="checkbox" checked={page} onChange={(event) => setPage(event.target.checked)} /> As a page
          </label>
        </div>
        {shown.map((one, i) => (
          <Shown key={`${starter}-${one}-${notes}-${page}-${i}`} starter={starter} state={one} notes={notes} page={page} n={i} />
        ))}
      </main>
    </div>
  );
}

function Shown({ starter, state, notes, page, n }: { starter: string; state: StateId; notes: boolean; page: boolean; n: number }) {
  const backend = useMemo(() => new DesignBackend(starter, state, notes), [starter, state, notes]);
  const [side, setSide] = useState<SmartSide>("smart");
  const path = `library/${starter}-${state}-${n}.md`;
  const title = starter.charAt(0).toUpperCase() + starter.slice(1);
  if (page) {
    return (
      <div className="smart-design-pane">
        <SmartPage pagePath={path} pageId={path} title={title} side={side} onSide={setSide} backend={backend} />
      </div>
    );
  }
  return (
    <div className="smart-design-text">
      <p>The words of the page stand over the block, as wide as it is, and run on to its right edge so that the row of tools can be seen over them.</p>
      <SmartBlock pagePath={path} pageId={path} title={title} scope="library/design.md" backend={backend} />
      <p>
        And they go on under it.{" "}
        <button type="button" onClick={() => backend.edit()}>
          Change its code
        </button>
      </p>
    </div>
  );
}
