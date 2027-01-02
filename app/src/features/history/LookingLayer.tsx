// The page itself as it was: an earlier version over the page's own column,
// with a bar to walk through the versions, see what each changed, name one or
// go back to it. The page being edited stays behind it as it is, with its
// text, caret, scroll and undo: it is only out of sight and out of reach.

import "./history.css";
import "./looking.css";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import { say } from "../../lib/say";
import { scrollBack } from "../../lib/scroll-back";
import { Button, IconButton } from "../../ui/Button";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Wait } from "../../ui/Wait";
import { ChangeSteps } from "../changes/ChangeSteps";
import { ReadPage, type ReadHandle } from "../changes/ReadPage";
import type { FileProvider } from "../pages/editor/files";
import type { LinkProvider } from "../pages/editor/links";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { readPageMeta } from "../pages/page/page-meta";
import { errorText, type PanelPage } from "../panel/page-edit";
import { clock } from "../review/group";
import { nowAt } from "../workspace/drafts";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { BlockTools } from "./BlockTools";
import { stepFrom, type Entry } from "./entries";
import { countOf, whenShort, whenText, type Count } from "./entry-words";
import { VersionName, WhoDot } from "./EntryRow";
import { lookAt, scrolledTo, stopLooking, useLooking, type Look } from "./look-state";
import { saidName } from "./looking";
import { NameVersion } from "./NameVersion";
import { restorePage } from "./put-back";
import { versionText } from "./version-texts";

interface LayerProps {
  look: Look;
  place: string;
  page: PanelPage;
  /** The page's frame, whose column it lies over. */
  frame: RefObject<HTMLElement | null>;
  files: FileProvider;
  links: LinkProvider;
  pageKey: string;
}

/** A version as it was read, with the one before it. */
interface Shown {
  entry: Entry;
  /** Null when the page was not there. */
  body: string | null;
  title: string;
  icon: string;
  before: string | null;
  count: Count;
}

/** The version before an entry. The history read so far may end with the entry: then the next older one is asked for. */
async function beforeOf(client: PanelPage["client"], path: string, { entries, entry }: Look) {
  if (entry.before !== undefined) return entry.before;
  const read = entries.reduce((sum, one) => sum + one.versions.length, 0);
  // Names stand in it as entries too, so a few more than one.
  const older = await client.history(path, read + 50);
  const oldest = entry.versions.at(-1)!.id;
  return older.slice(older.findIndex((c) => c.id === oldest) + 1).find((c) => !(c.label && c.summary.startsWith("version: "))) ?? null;
}

/** Reads what `look` shows. What was read last stays until the next is there, so walking through versions does not flash. */
function useShown({ client }: PanelPage, look: Look): { shown: Shown | null; error: string | null } {
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { entry, path } = look;
  const latest = useRef(look);
  latest.current = look;
  useEffect(() => {
    let live = true;
    void (async () => {
      const before = await beforeOf(client, path, latest.current);
      const [text, old] = await Promise.all([versionText(client, path, entry.version), before ? versionText(client, path, before) : null]);
      if (!live) return;
      const { prefix, body } = splitFrontmatter(text ?? "");
      const meta = readPageMeta(prefix);
      setShown({ entry, body: text === null ? null : body, title: meta.title, icon: meta.icon ?? "", before: old === null ? null : splitFrontmatter(old).body, count: countOf(old, text) });
      setError(null);
    })().catch((err: unknown) => live && setError(errorText(err)));
    return () => {
      live = false;
    };
  }, [client, path, entry.id, entry.version.id]);
  return { shown, error };
}

/** Lies over the page's column and keeps the page behind it out of sight and reach. The room it leaves at the left and its width are the page's own. */
function useOverPage(place: string, frame: RefObject<HTMLElement | null>, layer: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const box = frame.current;
    const main = box?.querySelector<HTMLElement>(":scope > .kasten-page-main");
    if (!box || !main) return;
    const had = document.activeElement;
    const fit = () => {
      const [outer, inner] = [box.getBoundingClientRect(), main.getBoundingClientRect()];
      layer.current?.style.setProperty("left", `${inner.left - outer.left}px`);
      layer.current?.style.setProperty("width", `${inner.width}px`);
    };
    box.setAttribute("data-looking", "");
    main.inert = true;
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(main);
    sizes.observe(box);
    return () => {
      sizes.disconnect();
      box.removeAttribute("data-looking");
      main.inert = false;
      // A tab that is hidden is still looking: the focus is another tab's now.
      if (useLooking.getState().at[place]) return;
      // What had the focus gets it back, unless something else has it by now.
      const free = document.activeElement === null || document.activeElement === document.body || layer.current?.contains(document.activeElement);
      if (free && had instanceof HTMLElement && had !== document.body && had.isConnected) had.focus({ preventScroll: true });
    };
  }, [place, frame, layer]);
}

export function LookingLayer({ look, place, page, frame, files, links, pageKey }: LayerProps) {
  const layer = useRef<HTMLElement>(null);
  useOverPage(place, frame, layer);
  const { shown, error } = useShown(page, look);
  const { entry, entries } = look;
  const changes = usePrefs((s) => s.historyChanges);
  const [handle, setHandle] = useState<ReadHandle | null>(null);
  const [asking, setAsking] = useState<"restore" | "name" | null>(null);
  const [busy, setBusy] = useState(false);
  const [older, newer] = useMemo(() => [stepFrom(entries, entry, "older"), stepFrom(entries, entry, "newer")], [entries, entry]);
  const back = useCallback(() => void stopLooking(place), [place]);
  const go = (to: Entry | null) => to && lookAt(place, { ...look, entry: to });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !freeKey(event) || modalOpen() || !inFocusedPane(layer.current)) return;
      event.preventDefault();
      back();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back]);

  const when = whenText(entry.version.time);
  useEffect(() => {
    say(`Showing the page at ${when}`);
  }, [when]);

  // Where the reader was: a box that was hidden forgets it, and so does a page that started again.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stop = scrollBack(new Map([["page", { top: scrolledTo.get(place) ?? 0, left: 0 }]]), () => scroller.current);
    return stop;
  }, [place]);

  const restore = async () => {
    setBusy(true);
    const done = await restorePage(page, entry.version);
    setBusy(false);
    setAsking(null);
    if (done) back();
  };
  const name = async (label: string) => {
    try {
      await page.client.nameVersion(nowAt(page.session.path), label, entry.version.id);
      lookAt(place, { ...look, entry: { ...entry, label } });
      saidName();
      setAsking(null);
    } catch (err) {
      useWorkspace.getState().toast(`Could not name the version: ${errorText(err)}`, "failed");
    }
  };

  const drawn = changes && shown !== null && shown.before !== null;
  return (
    <section ref={layer} className="history-layer" aria-label={`The page at ${when}`}>
      <div className="history-bar" role="toolbar" aria-label="Earlier version">
        <IconButton icon="chevron-left" size="sm" label="Older version" disabled={!older} onClick={() => go(older)} />
        <IconButton icon="chevron" size="sm" label="Newer version" disabled={!newer} onClick={() => go(newer)} />
        <span className="history-bar-when">
          <strong title={new Date(entry.version.time).toLocaleString()}>{whenShort(entry.version.time)}</strong>
          <span className="history-bar-who">
            <WhoDot who={entry.who} />
            {entry.who.name}
          </span>
          {entry.label && asking !== "name" && (
            <span className="history-bar-name">
              <VersionName label={entry.label} />
            </span>
          )}
        </span>
        <button type="button" role="switch" aria-checked={changes} className="history-switch" onClick={() => usePrefs.getState().set({ historyChanges: !changes })}>
          <span className="history-switch-knob" aria-hidden="true" />
          Show changes
        </button>
        {drawn && handle && handle.count > 0 && <ChangeSteps count={handle.count} current={handle.current} onNext={() => handle.next()} onPrevious={() => handle.previous()} />}
        <span className="history-bar-end">
          {asking === "name" ? (
            <NameVersion label={entry.label ?? ""} onName={(label) => void name(label)} onClose={() => setAsking(null)} />
          ) : (
            <Button size="sm" tone="quiet" onClick={() => setAsking("name")}>
              Name…
            </Button>
          )}
          <Button size="sm" tone="quiet" disabled={shown?.body == null || shown.entry.version.id !== entry.version.id} onClick={() => setAsking("restore")}>
            Restore
          </Button>
          <Button size="sm" tone="primary" title="Exit history (Esc)" onClick={back}>
            Exit history
          </Button>
        </span>
      </div>
      <div ref={scroller} className="history-page" onScroll={(event) => void scrolledTo.set(place, event.currentTarget.scrollTop)}>
        <div className="kasten-page-column">
          {error ? (
            <p className="kasten-note-message">This version could not be read: {error}</p>
          ) : !shown ? (
            <Wait view label="Reading this version" />
          ) : shown.body === null ? (
            <p className="kasten-note-message">This version has no copy of the page.</p>
          ) : (
            <>
              <div className="history-title">
                {shown.icon && <IconOrEmoji icon={shown.icon} className="history-icon" />}
                <h1>{shown.title || page.session.called}</h1>
              </div>
              {changes && <Told shown={shown} />}
              <ReadPage body={shown.body} pageKey={pageKey} files={files} links={links} against={drawn ? shown.before : null} shows="after" onReady={setHandle} label={`The page at ${whenText(shown.entry.version.time)}`} />
              {handle && <BlockTools handle={handle} then={shown.body} before={drawn ? shown.before : null} page={page} />}
            </>
          )}
        </div>
      </div>
      {asking === "restore" && (
        <ConfirmDialog title="Restore this version?" confirm="Restore" busy={busy} onConfirm={() => void restore()} onClose={() => setAsking(null)}>
          <p>Put the page back to how it was at {clock(entry.version.time)}? What it says now stays in the history.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

/** What the drawn changes do not show: the first version, the properties, or that the text is the same. */
function Told({ shown: { before, count } }: { shown: Shown }) {
  const details = count.details.length > 0 && `Properties changed: ${count.details.join(", ")}`;
  const text = before === null ? "The first version of the page" : details || (count.text ? null : "The text did not change");
  return text ? <p className="history-told">{text}</p> : null;
}

export default LookingLayer;
