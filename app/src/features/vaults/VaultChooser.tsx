import "./vaults.css";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { listKits, openVault, vaultChoices, type VaultChoices } from "../../lib/api";
import type { KitInfo } from "../../lib/vault/types";
import { BrandMark } from "../../ui/BrandMark";
import { Disclosure } from "../../ui/Disclosure";
import { writeEverythingOrStop } from "../workspace/page/before-exit";
import { Icon } from "../../ui/Icon";
import { focusIsLost } from "../../ui/place";
import { baseName, FolderPicker } from "./FolderPicker";
import { askToKeepSafe } from "../backup/told-up-front";
import { openOnFirstRun } from "./first-page";
import { FirstScreen, type Way } from "./FirstScreen";
import { FolderNote, useSurvey } from "./FolderNote";
import { KitChoice } from "./KitChoice";
import { NotOpened } from "./NotOpened";
import { Button, Card, Field } from "./parts";
import { RestoreCard } from "./RestoreCard";
import { SyncedNote, useSynced } from "./SyncedNote";
import { folderName, inside, parentOf } from "./paths";

type Picking = "location" | "folder" | null;

/** The first screen, and Settings' "Switch vault": make a new vault in a
 * folder you pick, open a folder, which says what it holds first, or restore
 * one from a backup. The app restarts on the choice. The first screen asks
 * for one thing at a time (FirstScreen.tsx) and offers the example too. */
export function VaultChooser({ problem, onCancel }: { problem?: string | null; onCancel?: () => void }) {
  const [choices, setChoices] = useState<VaultChoices | null>(null);
  const [name, setName] = useState("Kasten");
  const [location, setLocation] = useState("");
  const [folder, setFolder] = useState("");
  const [picking, setPicking] = useState<Picking>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pressed = useRef<Element | null>(null);
  const [kits, setKits] = useState<KitInfo[]>([]);
  const [kit, setKit] = useState<string | null>(null);
  // Nothing is open and nothing went wrong: somebody's first look at the app.
  const first = !onCancel && !problem;
  const [way, setWay] = useState<Way | null>(null);
  const survey = useSurvey(folder);
  const where = location.trim() ? inside(location.trim(), folderName(name)) : "";
  const syncedWhere = useSynced(where);
  const syncedFolder = useSynced(folder);

  useEffect(() => {
    listKits().then(
      (found) => {
        setKits(found);
        // A first vault starts plain, on Home with its first steps; a kit is there to pick.
        if (!first) setKit(found.find((k) => k.recommended)?.id ?? null);
      },
      () => {},
    );
    // Once, on showing.
  }, []);

  useEffect(() => {
    vaultChoices().then(
      (found) => {
        setChoices(found);
        if (found) setLocation(parentOf(found.suggested));
      },
      () => {},
    );
  }, []);

  // The buttons are off while a vault opens, which takes the focus from the one pressed: it has it again when that failed.
  useEffect(() => {
    if (!busy && focusIsLost() && pressed.current instanceof HTMLElement) pressed.current.focus();
  }, [busy]);

  const go = async (path: string, create: boolean, label: string) => {
    if (!path.trim()) return setError("Type a folder path first.");
    pressed.current = document.activeElement;
    setBusy(label);
    setError(null);
    try {
      // What was typed a moment ago stays with the vault it belongs to; what cannot be saved keeps this one open.
      await writeEverythingOrStop();
      const starter = create ? kits.find((k) => k.id === kit) : undefined;
      if (starter) openOnFirstRun(starter.home);
      if (create) askToKeepSafe();
      await openVault(path, create, create ? name : undefined, starter?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  // The vault the app is set to open, and did not.
  const closed = problem && choices?.current && !choices.open ? choices.current : null;

  const submit = (run: () => void) => (event: FormEvent) => {
    event.preventDefault();
    run();
  };

  const makeCard = (
    <Card icon={first ? "compose" : "sparkle"} title={first ? "Make a new folder for my notes" : "Create a new vault"} detail={first ? "It gets the name you give it, and everything you write goes in there." : "A folder in KastenFlow’s own format: projects, journal, inbox, templates and tags, with history from the start."}>
      <form onSubmit={submit(() => void go(where, true, "Creating…"))} className="flex flex-1 flex-col gap-2">
        <Field label="Name" value={name} onChange={setName} placeholder="Kasten" />
        <Field label="Location" value={location} onChange={setLocation} placeholder="~/Documents" mono browse={choices ? () => setPicking("location") : undefined} />
        {where && (
          <p className="text-12 text-muted">
            Creates <code className="break-all font-mono text-12 text-ink">{where}</code>
          </p>
        )}
        <SyncedNote app={syncedWhere} />
        {first ? (
          kits.length > 0 && (
            <Disclosure title="Start with ready-made pages" meta={kits.find((k) => k.id === kit)?.name}>
              <KitChoice kits={kits} value={kit} onChange={setKit} />
            </Disclosure>
          )
        ) : (
          <KitChoice kits={kits} value={kit} onChange={setKit} />
        )}
        <div className="flex-1" />
        <Button busy={busy === "Creating…"} disabled={Boolean(busy)} primary>
          {busy === "Creating…" ? "Creating…" : first ? "Make the folder" : "Create vault"}
        </Button>
      </form>
    </Card>
  );
  const openCard = (
    <Card icon="folder-open" title={first ? "Open one I have" : "Open a folder"} detail="A KastenFlow vault, or any folder of Markdown notes, such as an Obsidian vault or a Logseq graph: it says what it holds before you open it.">
      <form onSubmit={submit(() => void go(folder, false, "Opening…"))} className="flex flex-1 flex-col gap-2">
        <Field label="Folder" value={folder} onChange={setFolder} placeholder="~/Notes" mono browse={choices ? () => setPicking("folder") : undefined} />
        <FolderNote survey={survey} />
        <SyncedNote app={syncedFolder} />
        <div className="flex-1" />
        <Button primary={first} busy={busy === "Opening…"} disabled={Boolean(busy) || survey?.kind === "newer"}>
          {busy === "Opening…" ? "Opening…" : survey?.kind === "kasten" ? "Open vault" : "Open folder"}
        </Button>
      </form>
    </Card>
  );
  const restoreCard = <RestoreCard location={location} onLocation={setLocation} />;

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pb-20 pt-16">
      <div className="flex items-center gap-3">
        <BrandMark tile className="size-12" />
        <div className="flex-1">
          <h1 className="text-28 font-bold tracking-tight">{onCancel ? "Switch vault" : problem ? "Open a vault" : "Welcome to KastenFlow"}</h1>
          <p className="text-14 text-muted">Your notes stay plain Markdown files in a folder you own, with history for every change.</p>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-13 ring-1 ring-line hover:bg-hover">
            Cancel
          </button>
        )}
      </div>

      {closed ? (
        <NotOpened path={closed} problem={problem ?? null} busy={Boolean(busy)} onAgain={() => void go(closed, false, "Opening…")} />
      ) : (
        problem && <p className="mt-6 rounded-xl bg-warning/10 px-4 py-3 text-13 text-warning">{problem}</p>
      )}
      {choices?.fromEnv && (
        <p className="mt-6 rounded-xl bg-soft px-4 py-3 text-13">KASTEN_VAULT is set, so it opens instead of what you choose here until it is unset.</p>
      )}

      {first ? (
        <FirstScreen way={way} onWay={setWay} busy={Boolean(busy)} make={makeCard} open={openCard} restore={restoreCard} />
      ) : (
        <>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {makeCard}
            {openCard}
          </div>
          <div className="mt-4">{restoreCard}</div>
        </>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-13 text-danger">
          {error}
        </p>
      )}

      {picking && (
        <FolderPicker
          title={picking === "location" ? "Where to make the vault" : "Open a folder"}
          start={picking === "location" ? location : folder || location}
          pickLabel={picking === "location" ? "Make it in" : "Choose"}
          onClose={() => setPicking(null)}
          onPick={(path) => {
            if (picking === "location") setLocation(path);
            else setFolder(path);
            setPicking(null);
          }}
        />
      )}

      {choices && choices.recent.length > 0 && !(first && way) && (
        <section className="mt-10" aria-label="Recent vaults">
          <h2 className="text-12 font-medium tracking-[0.06em] text-muted">Recent</h2>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-canvas shadow-card">
            {choices.recent.map((path) => (
              <li key={path} className="flex items-center gap-3 px-4 py-2.5">
                <Icon name="folder" className="size-4 text-muted" />
                {/* The name first: of a long path only the start would show, which many vaults share. */}
                <span className="min-w-0 flex-1" title={path}>
                  <span className="block truncate text-13">{baseName(path)}</span>
                  <span className="block truncate font-mono text-12 text-muted">{path}</span>
                </span>
                {path === choices.current && choices.open ? (
                  <span className="text-12 text-muted">Open now</span>
                ) : (
                  <button type="button" aria-label={`Open ${path}`} disabled={Boolean(busy)} onClick={() => void go(path, false, "Opening…")} className="rounded-md px-2.5 py-1 text-13 ring-1 ring-line hover:bg-hover">
                    Open
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
