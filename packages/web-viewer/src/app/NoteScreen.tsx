// A note to read, with what belongs to it: its properties, the pages under
// it, and the notes that link to it.

import { useEffect, useRef, useState } from "react";

import { dayOf } from "../core/dates";
import { vaultPath } from "../render/index";
import { changedAt, type NoteInfo } from "../core/note";
import { dayName } from "../core/vault";
import type { Drawn } from "../engine/library";
import { useApp, useSession, useToday } from "./context";
import { useDrawn } from "./JournalScreen";
import { PageView, toHeading } from "./page/PageView";
import { VaultPicture } from "./page/Picture";
import { Button, Empty, Go, Group, Icon, NoteIcon, Row, Title } from "./parts";
import { Screen } from "./Screen";

const COVERS: Record<string, string> = {
  "solid-red": "rgb(224 62 62)",
  "solid-yellow": "rgb(223 171 1)",
  "solid-blue": "rgb(11 110 153)",
  "solid-beige": "rgb(233 229 227)",
  "gradient-dawn": "linear-gradient(120deg, #f6d365 0%, #fda085 100%)",
  "gradient-ocean": "linear-gradient(120deg, #89f7fe 0%, #66a6ff 100%)",
  "gradient-forest": "linear-gradient(120deg, #d4fc79 0%, #96e6a1 100%)",
  "gradient-dusk": "linear-gradient(120deg, #a18cd1 0%, #fbc2eb 100%)",
  "gradient-peach": "linear-gradient(120deg, #ffecd2 0%, #fcb69f 100%)",
  "gradient-night": "linear-gradient(120deg, #30cfd0 0%, #330867 100%)",
};

export function NoteScreen({ id, heading, shown }: { id: string; heading: string; shown: boolean }) {
  const { session } = useApp();
  const drawn = useDrawn(id);
  const body = useRef<HTMLElement>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 250);
    return () => clearTimeout(timer);
  }, []);
  const jumped = useRef("");
  useEffect(() => {
    if (!drawn || !heading || !shown || jumped.current === heading) return;
    // Its heading may be in a part that is still being drawn.
    const look = () => {
      if (body.current && toHeading(heading, document)) jumped.current = heading;
      return jumped.current === heading;
    };
    if (look()) return;
    const timer = setInterval(() => look() && clearInterval(timer), 80);
    const end = setTimeout(() => clearInterval(timer), 4000);
    return () => {
      clearInterval(timer);
      clearTimeout(end);
    };
  }, [drawn, heading, shown]);
  return (
    <Screen route={{ at: "note", id }} title={drawn ? <Title of={drawn.info.title} /> : ""} className="reading">
      {drawn ? (
        <article ref={body}>
          <Head drawn={drawn} />
          {drawn.info.smart && (
            <div className="page">
              <div className="card-link">
                <Icon name="layout" />
                <span className="card-name">Smart page</span>
                <small>Open it on your computer</small>
              </div>
            </div>
          )}
          <PageView page={drawn.page} path={id} />
          <Under note={drawn.info} />
          <Backlinks drawn={drawn} />
        </article>
      ) : drawn === null ? (
        <Empty icon="page" title="This note is not on this device">
          <p>It may have been moved or deleted, or it has not been fetched yet.</p>
          <Button onClick={() => void session.refresh()}>Look again</Button>
        </Empty>
      ) : (
        slow && <div className="skeleton" role="status" aria-label="Opening the note" />
      )}
    </Screen>
  );
}

function Head({ drawn: { info } }: { drawn: Drawn }) {
  const vault = useSession((s) => s.vault);
  const today = useToday();
  const picture = /\.(?:png|jpe?g|gif|webp|avif|svg)$/i.test(info.cover) ? vaultPath(info.path, info.cover) : null;
  const paint = Object.hasOwn(COVERS, info.cover) ? COVERS[info.cover] : undefined;
  const at = changedAt(info);
  const place = info.kind === "project" ? "Project" : vault.placeOf(info);
  const project = info.project && info.kind !== "project" ? vault.at(`projects/${info.project}/_project.md`) : undefined;
  const props = Object.entries(info.props).filter(([, value]) => (Array.isArray(value) ? value.length > 0 : value !== ""));
  return (
    <header className="head">
      {(paint ?? info.cover) && <div className="cover" style={paint ? { background: paint } : undefined}>{picture && <VaultPicture path={picture} alt="" />}</div>}
      {info.icon && (
        <div className="head-icon">
          <NoteIcon note={info} />
        </div>
      )}
      <h1>
        <Title of={info.title} />
      </h1>
      <p className="head-facts">
        {project ? <Go to={{ at: "note", id: project.path }}>{project.title}</Go> : place && <span>{place}</span>}
        {at > 0 && <time dateTime={info.updated || info.created}>{dayName(dayOf(new Date(at)), today)}</time>}
        {info.tags.map((tag) => (
          <Go key={tag} to={{ at: "tag", id: tag }} className="tag">
            {tag}
          </Go>
        ))}
      </p>
      {info.url && /^https?:\/\//i.test(info.url) && (
        <p className="head-url">
          <a href={info.url} target="_blank" rel="noopener noreferrer">
            <Icon name="link" /> {info.url.replace(/^https?:\/\/(?:www\.)?/i, "")}
          </a>
        </p>
      )}
      {props.length > 0 && (
        <details className="props">
          <summary>{props.length === 1 ? "1 property" : `${props.length} properties`}</summary>
          <dl>
            {props.map(([key, value]) => (
              <div key={key}>
                <dt>{key.replace(/_/g, " ")}</dt>
                <dd>{Array.isArray(value) ? value.join(", ") : value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </header>
  );
}

/** A project's pages and boards, or the pages under a page. */
function Under({ note }: { note: NoteInfo }) {
  const vault = useSession((s) => s.vault);
  const files = useSession((s) => s.files);
  const own = vault.at(note.path);
  const under = own ? vault.under(own) : [];
  const project = note.kind === "project" ? note.project : "";
  const places = project ? [...files.keys()].filter((path) => path.startsWith(`projects/${project}/`) && /\.(?:deck|canvas|drawio)$/i.test(path)) : [];
  const days = project ? vault.projectDays(project) : [];
  if (under.length + places.length + days.length === 0) return null;
  return (
    <>
      {under.length > 0 && (
        <Group name="Pages">
          {under.map((page) => (
            <Row key={page.path} to={{ at: "note", id: page.path }} icon={<NoteIcon note={page} />} title={page.title} />
          ))}
        </Group>
      )}
      {places.length > 0 && (
        <Group name="Slides and whiteboards">
          {places.map((path) => (
            <Row key={path} to={{ at: "file", id: path }} icon={<Icon name={path.endsWith(".deck") ? "present" : "board"} className="soft" />} title={(path.split("/").pop() ?? path).replace(/\.[^.]+$/, "")} side="On your computer" />
          ))}
        </Group>
      )}
      {days.length > 0 && (
        <Group name="Project journal">
          {days.map((day) => (
            <Row key={day.path} to={{ at: "note", id: day.path }} icon={<Icon name="journal" className="soft" />} title={<Title of={day.title} />} under={day.excerpt || undefined} />
          ))}
        </Group>
      )}
    </>
  );
}

function Backlinks({ drawn: { backlinks } }: { drawn: Drawn }) {
  if (backlinks.length === 0) return null;
  return (
    <Group name="Linked from" count={backlinks.length}>
      {backlinks.map((link) => (
        <Row key={link.path} to={{ at: "note", id: link.path }} icon={<NoteIcon note={{ icon: link.icon, kind: "page" }} />} title={<Title of={link.title} />} under={link.context || undefined} />
      ))}
    </Group>
  );
}
