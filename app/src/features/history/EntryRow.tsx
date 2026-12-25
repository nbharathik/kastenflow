// One entry of a history: what was done and when, and under it, quietly, by
// whom and how much. The count comes once the row is in view.

import "./history.css";

import { memo, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import type { VaultClient } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { clock } from "../review/group";
import type { Entry, Who } from "./entries";
import { countText, type Count } from "./entry-words";
import { askCount, knownCount } from "./version-texts";

/** A row's height in pixels, for the lists that draw only what is in view. */
export const ENTRY_HEIGHT = 48;

/** A dot in the agent's own colour; a person has a quiet one. */
export function WhoDot({ who }: { who: Who }) {
  return <span aria-hidden="true" className={`history-dot${who.kind === "agent" ? " is-agent" : ""}`} style={who.hue === null ? undefined : ({ "--history-hue": who.hue } as CSSProperties)} />;
}

/** The name a version was given, with its mark. */
export function VersionName({ label }: { label: string }) {
  return (
    <>
      <Icon name="bookmark" className="history-named size-3.5" />
      {label}
    </>
  );
}

/** "Edited", "Renamed from Old": what an entry did, without the page's name. */
export const didText = ({ words, version }: Entry): string => (words.action ? [words.action, words.detail].filter(Boolean).join(" ") : version.summary);

/** How much the entry changed, asked for once `row` is in view. Entries of several pages, and the oldest one read, have no answer. */
function useCount(row: RefObject<HTMLElement | null>, entry: Entry, client: VaultClient | undefined, path: string | undefined): Count | undefined {
  const [, setHeard] = useState(0);
  const count = client && path ? knownCount(client, path, entry) : undefined;
  const asks = client !== undefined && path !== undefined && entry.before !== undefined && count === undefined;
  useEffect(() => {
    if (!asks) return;
    let takeBack = () => {};
    const ask = () => {
      takeBack();
      takeBack = askCount(client, path, entry, () => setHeard((n) => n + 1));
    };
    const el = row.current?.closest("[data-row]");
    if (!el || typeof IntersectionObserver === "undefined") {
      ask();
      return () => takeBack();
    }
    const seen = new IntersectionObserver((all) => (all.at(-1)!.isIntersecting ? ask() : takeBack()));
    seen.observe(el);
    return () => {
      seen.disconnect();
      takeBack();
    };
  }, [asks, client, path, entry]);
  return count;
}

export interface EntryRowProps {
  entry: Entry;
  /** To count the words of a page's versions; left out, nothing is counted. */
  client?: VaultClient;
  path?: string;
  /** The saves in it are shown under it. */
  open?: boolean;
  onOpen?: (id: string) => void;
  /** One of the saves in the entry above it. */
  inner?: boolean;
}

export const EntryRow = memo(function EntryRow({ entry, client, path, open = false, onOpen, inner = false }: EntryRowProps) {
  const { version, versions, who, label, page } = entry;
  const line = useRef<HTMLSpanElement>(null);
  const count = useCount(line, entry, client, path);
  const did = didText(entry);
  const title = label ?? page ?? did;
  const much = count && countText(count);
  const saves = versions.length;
  return (
    <Row
      id={entry.id}
      title={title}
      className={`history-row${inner ? " is-inner" : ""}`}
      mark={<WhoDot who={who} />}
      detail={
        <span ref={line} title={version.message}>
          {[who.name, title !== did && did, saves > 1 && `${saves} saves`, much, version.approvedBy && version.approvedBy !== "autonomous-mode" && `approved by ${version.approvedBy}`].filter(Boolean).join(" · ")}
        </span>
      }
      facts={
        <time dateTime={new Date(version.time).toISOString()} title={new Date(version.time).toLocaleString()}>
          {clock(version.time)}
        </time>
      }
      actions={
        saves > 1 && onOpen ? (
          <IconButton icon="chevron" size="sm" className="history-unfold" label={open ? "Hide the saves in it" : `Show the ${saves} saves in it`} aria-expanded={open} onClick={() => onOpen(entry.id)} />
        ) : undefined
      }
    >
      {label ? <VersionName label={label} /> : title}
    </Row>
  );
});
