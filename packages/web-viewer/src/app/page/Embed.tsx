// What a page shows of another: a short piece of a note, or the name of a
// deck, a whiteboard or a table that opens on the computer.

import { useContext, useEffect, useState } from "react";

import type { Page, Target } from "../../render/index";
import { useApp } from "../context";
import { Icon } from "../parts";
import { FILE_ICONS, HereContext, PageView, TargetLink } from "./PageView";

/** Pages inside pages inside pages are only named. */
const DEEPEST = 1;
const MOST = 60;

export const FILE_WORDS = { deck: "Slides", board: "Whiteboard", diagram: "Diagram", database: "Table", pdf: "PDF", picture: "Picture", latex: "LaTeX", other: "File" } as const;

export function EmbedView({ target, heading, label }: { target: Target; heading: string; label: string }) {
  const { session } = useApp();
  const { depth } = useContext(HereContext);
  const path = target.to === "note" ? target.path : "";
  const [page, setPage] = useState<Page | null>(null);
  useEffect(() => {
    if (!path || depth >= DEEPEST) return;
    let gone = false;
    const show = async () => {
      const found = (await session.engine.embed(path, heading)) ?? ((await session.fetchNote(path)) ? await session.engine.embed(path, heading) : null);
      if (!gone && found) setPage(found.blocks.length > MOST ? { ...found, blocks: found.blocks.slice(0, MOST), footnotes: [] } : found);
    };
    show().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [session, path, heading, depth]);
  if (target.to === "file" || target.to === "tag") {
    const kind = target.to === "tag" ? "database" : target.kind;
    return (
      <TargetLink target={target} className="card-link">
        <Icon name={FILE_ICONS[kind]} />
        <span className="card-name">{label}</span>
        <small>{target.to === "tag" ? "Notes with this tag" : FILE_WORDS[kind]}</small>
      </TargetLink>
    );
  }
  return (
    <div className="embed">
      <TargetLink target={target} className="embed-name">
        {label}
      </TargetLink>
      {page && <PageView page={page} path={path} depth={depth + 1} whole />}
    </div>
  );
}
