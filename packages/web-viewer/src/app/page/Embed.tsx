// What a page shows of another: a short piece of a note, or the name of a
// deck, a whiteboard or a table that opens on the computer.

import { useContext, useEffect, useState } from "react";

import type { Page, Target } from "../../render/index";
import { useApp, useSession } from "../context";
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
  const smart = useSession((s) => s.vault.at(path)?.smart ?? false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    if (!path || depth >= DEEPEST) return;
    let gone = false;
    const show = async () => {
      const found = (await session.engine.embed(path, heading)) ?? ((await session.fetchNote(path)) ? await session.engine.embed(path, heading) : null);
      if (gone || !found) return;
      setCut(found.blocks.length > MOST);
      setPage(found.blocks.length > MOST ? { ...found, blocks: found.blocks.slice(0, MOST), footnotes: [] } : found);
    };
    show().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [session, path, heading, depth]);
  if (smart) {
    return (
      <TargetLink target={target} className="card-link">
        <Icon name="layout" />
        <span className="card-name">{label}</span>
        <small>Smart page, on your computer</small>
      </TargetLink>
    );
  }
  if (target.to === "view") {
    return (
      <TargetLink target={target} className="card-link">
        <Icon name="layout" />
        <span className="card-name">{label}</span>
        <small>Live view, on your computer</small>
      </TargetLink>
    );
  }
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
      {cut && (
        <TargetLink target={target} className="embed-rest">
          Open the note for the rest
        </TargetLink>
      )}
      {target.to === "nowhere" && <p className="soft">Not in your notes</p>}
    </div>
  );
}
