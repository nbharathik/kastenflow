// A file that is no note: a deck by what its slides say, a picture as
// it is, everything else by its name, to be opened on the computer.

import { languageOf } from "@kasten-slides/react/language-of";
import { useEffect, useMemo, useState } from "react";

import { slideWords } from "../core/deck";
import { fileKind, fileTitle } from "../core/paths";
import { sayTrouble } from "../github/errors";
import { useApp, useSession } from "./context";
import { DeckFrame } from "./DeckFrame";
import { OWN_KINDS } from "./FileRow";
import { FILE_WORDS } from "./page/Embed";
import { FILE_ICONS } from "./page/PageView";
import { VaultPicture } from "./page/Picture";
import { Button, Empty, Group, Icon, Row } from "./parts";
import { Screen } from "./Screen";

const LARGEST_DECK = 8_000_000;

export function FileScreen({ id }: { id: string }) {
  const kind = fileKind(id);
  const entry = useSession((s) => s.files.get(id));
  // A LaTeX document goes by its folder's name; its other sources are files like any.
  const holds = useSession((s) => (kind === "latex" ? (s.vault.file(id)?.holds ?? "") : ""));
  const title = holds.split("/").pop() || fileTitle(id);
  const own = kind === "latex" ? holds !== "" : OWN_KINDS.has(kind);
  return (
    <Screen route={{ at: "file", id }} title={title}>
      {!entry ? (
        <Empty icon="attach" title="This file is not in your notes any more" />
      ) : kind === "picture" ? (
        <div className="picture-page">
          <VaultPicture path={id} alt={title} />
        </div>
      ) : kind === "deck" && entry.size < LARGEST_DECK ? (
        <Slides path={id} sha={entry.sha} title={title} />
      ) : (
        <>
          <div className="file-card">
            <Icon name={FILE_ICONS[kind]} />
            <h2>{title}</h2>
            <p>{own ? `${holds ? "LaTeX document" : FILE_WORDS[kind]}: open it in KastenFlow on your computer.` : `${FILE_WORDS[kind]}, ${sizeOf(entry.size)}`}</p>
            {!own && <SaveCopy path={id} />}
          </div>
          {holds && <Sources folder={holds} main={id} />}
        </>
      )}
    </Screen>
  );
}

/** What else lies in a LaTeX document's folder, its PDF first if it was kept there. */
function Sources({ folder, main }: { folder: string; main: string }) {
  const files = useSession((s) => s.files);
  const inside = [...files.keys()].filter((path) => path !== main && path.startsWith(`${folder}/`)).sort((a, b) => Number(fileKind(b) === "pdf") - Number(fileKind(a) === "pdf") || (a < b ? -1 : 1));
  if (inside.length === 0) return null;
  return (
    <Group name="Files">
      {inside.map((path) => (
        <Row key={path} to={{ at: "file", id: path }} icon={<Icon name={FILE_ICONS[fileKind(path)]} className="soft" />} title={path.slice(folder.length + 1)} />
      ))}
    </Group>
  );
}

const sizeOf = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} kB`);

/** The slides to swipe through, and under them what they say with the notes, to read before a talk. */
function Slides({ path, sha, title }: { path: string; sha: string; title: string }) {
  const { session } = useApp();
  const [text, setText] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  useEffect(() => {
    let gone = false;
    session.file(path).then(
      (bytes) => !gone && setText(new TextDecoder().decode(bytes)),
      (error: unknown) => !gone && setTrouble(sayTrouble(error)),
    );
    return () => {
      gone = true;
    };
  }, [session, path, sha]);
  const slides = useMemo(() => (text === null ? null : slideWords(text)), [text]);
  const language = useMemo(() => (slides && languageOf(slides.flatMap((s) => [s.title, ...s.words, s.notes]).join(" "))) ?? undefined, [slides]);
  if (trouble) return <p className="deck-trouble">{trouble}</p>;
  if (text === null) return null;
  if (!slides) return <Empty icon="present" title="This deck cannot be read" />;
  if (slides.length === 0) return <Empty icon="present" title="No slides yet" />;
  return (
    <>
      <DeckFrame key={sha} path={path} text={text} title={title} />
      <section className="group">
        <h2 className="group-name">
          Slides <span className="count">{slides.length}</span>
        </h2>
        <ol className="outline" lang={language}>
          {slides.map((slide, i) => (
            <li key={i}>
              <h3 className={slide.title ? undefined : "soft"}>
                {slide.title || "No title"}
                {slide.hidden && <small> (hidden)</small>}
              </h3>
              {slide.words.map((line, at) => (
                <p key={at}>{line}</p>
              ))}
              {slide.notes && (
                <aside aria-label="Notes" className="slide-notes">
                  {slide.notes}
                </aside>
              )}
            </li>
          ))}
        </ol>
      </section>
    </>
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
