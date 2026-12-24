// A file that is no note: a deck by the titles of its slides, a picture as
// it is, everything else by its name, to be opened on the computer.

import { useEffect, useState } from "react";

import { slideTitles } from "../core/deck";
import { fileKind, fileTitle } from "../core/paths";
import { sayTrouble } from "../github/errors";
import { useApp, useSession } from "./context";
import { FILE_WORDS } from "./page/Embed";
import { FILE_ICONS } from "./page/PageView";
import { VaultPicture } from "./page/Picture";
import { Button, Empty, Icon } from "./parts";
import { Screen } from "./Screen";

/** Kinds that only KastenFlow opens; any other file can be saved and opened with the phone's own apps. */
const OWN = new Set(["deck", "board", "diagram", "database"]);
const LARGEST_DECK = 8_000_000;

export function FileScreen({ id }: { id: string }) {
  const kind = fileKind(id);
  const entry = useSession((s) => s.files.get(id));
  const title = fileTitle(id);
  return (
    <Screen route={{ at: "file", id }} title={title}>
      {!entry ? (
        <Empty icon="attach" title="This file is not in your notes any more" />
      ) : kind === "picture" ? (
        <div className="picture-page">
          <VaultPicture path={id} alt={title} />
        </div>
      ) : (
        <>
          <div className="file-card">
            <Icon name={FILE_ICONS[kind]} />
            <h2>{title}</h2>
            <p>{OWN.has(kind) ? `${FILE_WORDS[kind]}: open it in KastenFlow on your computer.` : `${FILE_WORDS[kind]}, ${sizeOf(entry.size)}`}</p>
            {!OWN.has(kind) && <SaveCopy path={id} />}
          </div>
          {kind === "deck" && entry.size < LARGEST_DECK && <Outline path={id} sha={entry.sha} />}
        </>
      )}
    </Screen>
  );
}

const sizeOf = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} kB`);

function Outline({ path, sha }: { path: string; sha: string }) {
  const { session } = useApp();
  const [titles, setTitles] = useState<string[] | null>(null);
  useEffect(() => {
    let gone = false;
    session.file(path).then(
      (bytes) => !gone && setTitles(slideTitles(new TextDecoder().decode(bytes))),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [session, path, sha]);
  if (!titles || titles.length === 0) return null;
  return (
    <section className="group">
      <h2 className="group-name">
        Slides <span className="count">{titles.length}</span>
      </h2>
      <ol className="outline">
        {titles.map((title, i) => (
          <li key={i} className={title ? undefined : "soft"}>
            {title || "No title"}
          </li>
        ))}
      </ol>
    </section>
  );
}

function SaveCopy({ path }: { path: string }) {
  const { session } = useApp();
  const [state, setState] = useState<"" | "busy" | string>("");
  const save = async () => {
    setState("busy");
    try {
      // Always as a file to keep, never shown here: a page or a drawing among the files could hold a script.
      const address = URL.createObjectURL(new Blob([await session.file(path)], { type: "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = address;
      link.download = path.split("/").pop() ?? "file";
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), 60_000);
      setState("");
    } catch (error) {
      setState(sayTrouble(error));
    }
  };
  return (
    <>
      <Button icon="download" disabled={state === "busy"} onClick={() => void save()}>
        {state === "busy" ? "Getting it" : "Save a copy"}
      </Button>
      {state && state !== "busy" && <p className="field-error" role="alert">{state}</p>}
    </>
  );
}
