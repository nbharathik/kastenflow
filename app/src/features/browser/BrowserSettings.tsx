import { useRef, useState } from "react";

import { reflectBrowser } from "../../plugins/browser/link";
import { Button } from "../../ui/Button";
import { useDraft } from "../workspace/views/settings/drafts";
import { Block, Group, Note, resetOf, Row, Segmented, Switch } from "../workspace/views/settings/parts";
import { addressOf } from "./address";
import { browserBackend } from "./backend";
import { ENGINES, enginesOf, useBrowserPrefs, validEngineUrl, withFavourite, type WebLinks } from "./prefs";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Settings → Browser: the switch (off until turned on), the search engine,
 * favourite sites, where web links in pages open, and the browser's own data. */
export function BrowserSettings() {
  const prefs = useBrowserPrefs();
  const available = browserBackend().available;
  const [problem, setProblem] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const engines = enginesOf(prefs.custom);

  const turn = (on: boolean) => {
    setProblem(null);
    // The app's switch is the computer's; the Plugins page and the palette read the same one, so tell them.
    prefs
      .turn(on)
      .then((now) => reflectBrowser(now))
      .catch((err: unknown) => setProblem(message(err)));
  };

  return (
    <Group title="Browser">
      {available ? (
        <Switch id="browser.enabled" usual={false} checked={prefs.enabled} onChange={turn} />
      ) : (
        <Row id="browser.enabled" help="Web pages are shown by the app's own web view.">
          <span className="text-13 text-muted">Needs the desktop app</span>
        </Row>
      )}
      {problem && <Note tone="danger">{problem}</Note>}
      <Row id="browser.engine" {...resetOf(prefs.engine, "Google", (engine) => prefs.set({ engine }))}>
        <select
          aria-label="Search engine"
          value={engines.some((e) => e.name === prefs.engine) ? prefs.engine : engines[0]!.name}
          onChange={(event) => prefs.set({ engine: event.target.value })}
          className="ui-field kasten-set-select"
        >
          {engines.map((engine) => (
            <option key={engine.name} value={engine.name}>
              {engine.name}
            </option>
          ))}
        </select>
      </Row>
      <AddEngine />
      <Favourites />
      <Row id="browser.webLinks" {...resetOf(prefs.webLinks, "system", (webLinks: WebLinks) => prefs.set({ webLinks }))}>
        <Segmented<WebLinks>
          label="Open web links in"
          value={prefs.webLinks}
          options={[
            { id: "system", label: "The system browser" },
            { id: "tab", label: "A KastenFlow browser tab to the right" },
          ]}
          onChange={(webLinks) => prefs.set({ webLinks })}
        />
      </Row>
      <Row id="browser.clear">
        {cleared && <span className="text-13 text-muted">Cleared</span>}
        <Button
          size="sm"
          icon="trash"
          disabled={!available || !prefs.enabled}
          onClick={() => {
            setProblem(null);
            browserBackend()
              .clearData()
              .then(() => setCleared(true))
              .catch((err: unknown) => setProblem(message(err)));
          }}
        >
          Clear browsing data
        </Button>
      </Row>
      <Row id="browser.signin" detail="Some sites refuse sign-in in an embedded browser" />
    </Group>
  );
}

/** Adds a search engine of the person's own: a name and an address with `%s` where the words go. */
function AddEngine() {
  const { custom, engine, set } = useBrowserPrefs();
  return (
    <OwnList
      id="browser.addEngine"
      what="Engine"
      example="https://example.com/search?q=%s"
      items={custom}
      read={(name, typed) => {
        const url = addressOf(typed);
        if (!name || !url || !validEngineUrl(url)) return null;
        return { name, url };
      }}
      refuse={(name) => (ENGINES.some((e) => e.name.toLowerCase() === name.toLowerCase()) ? `${name} is in the list already. Give yours another name.` : null)}
      onAdd={(one) => set({ custom: [...custom.filter((c) => c.name !== one.name), one] })}
      onRemove={(one) => {
        const left = custom.filter((c) => c.name !== one.name);
        // The one searched with is gone: back to the usual one, not to this one again should it ever come back.
        set({ custom: left, ...(engine === one.name && !enginesOf(left).some((e) => e.name === one.name) ? { engine: ENGINES[0]!.name } : {}) });
      }}
    />
  );
}

/** Favourite sites, shown on a browser tab's start page. */
function Favourites() {
  const { favourites, set } = useBrowserPrefs();
  return (
    <OwnList
      id="browser.favourites"
      what="Favourite"
      example="https://example.com"
      items={favourites.map(({ title, url }) => ({ name: title, url }))}
      read={(name, typed) => {
        const url = addressOf(typed);
        return url ? { name: name || url.replace(/^https?:\/\/(www\.)?/i, ""), url } : null;
      }}
      onAdd={(one) => set({ favourites: withFavourite(favourites, one.url, one.name) })}
      onRemove={(one) => set({ favourites: favourites.filter((f) => f.url !== one.url) })}
    />
  );
}

interface Own {
  name: string;
  url: string;
}

interface OwnListProps {
  id: string;
  /** What one is called in the names of the fields. */
  what: string;
  /** An address, to show how one looks. */
  example: string;
  items: readonly Own[];
  /** What the fields say together; null while something is missing. */
  read(name: string, url: string): Own | null;
  /** Why a name cannot be taken. */
  refuse?(name: string): string | null;
  onAdd(one: Own): void;
  onRemove(one: Own): void;
}

/** A name and an address to add, Enter included, and those added before, each with a way to remove it. */
function OwnList({ id, what, example, items, read, refuse, onAdd, onRemove }: OwnListProps) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useDraft(name.trim() !== "" || url.trim() !== "");
  const problem = refuse?.(name.trim()) ?? null;
  const one = problem ? null : read(name.trim(), url);
  return (
    <Block id={id} titled>
      <form
        className="kasten-set-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!one) return;
          onAdd(one);
          setName("");
          setUrl("");
          first.current?.focus();
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <input ref={first} className="ui-field w-36" aria-label={`${what} name`} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="ui-field min-w-0 flex-1" aria-label={`${what} address`} placeholder={example} value={url} spellCheck={false} onChange={(e) => setUrl(e.target.value)} />
          <Button type="submit" size="sm" icon="plus" disabled={!one}>
            Add
          </Button>
        </div>
        {problem && (
          <p role="status" className="mt-1 text-12 text-warning">
            {problem}
          </p>
        )}
        {items.length > 0 && (
          <ul className="mt-2 text-13">
            {items.map((item) => (
              <li key={`${item.name} ${item.url}`} className="flex items-center gap-2 py-0.5">
                <span className="font-medium">{item.name}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{item.url}</span>
                <Button
                  size="sm"
                  tone="quiet"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => {
                    onRemove(item);
                    // Its row goes, and with it the focus.
                    first.current?.focus();
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </form>
    </Block>
  );
}
