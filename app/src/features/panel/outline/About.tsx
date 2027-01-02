// Facts about the page: counts, dates and where its file is. Folded, the
// heading says how long the page is.

import "./outline.css";

import { memo, useCallback, useEffect, useState } from "react";

import { relativeTime, stampDay } from "../../../lib/dates";
import { copyOrSay } from "../../../lib/said";
import { say } from "../../../lib/say";
import type { NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { PanelGroup } from "../../../ui/SidePanel";
import { readable } from "../../workspace/names";
import { countWords, pageText } from "../../workspace/page/page-dom";
import { usePageRead, type Editor, type Root } from "./page-read";

const KINDS: Record<string, string> = { page: "Page", card: "Card", journal: "Journal day", project: "Project", highlight: "Highlight", chat: "Chat", template: "Template" };

const sameText = (a: string, b: string) => a === b;
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

interface AboutProps {
  note: NoteMeta;
  root: Root;
  editor?: Editor;
  ready?: number;
  /** The page's Markdown, for the counts until the editor is there. */
  body: string;
}

export const About = memo(
  function About({ note, root, editor, ready = 0, body }: AboutProps) {
    const read = useCallback((page: HTMLElement) => editor?.current?.pageWords?.() ?? (page.querySelector(".ProseMirror") ? pageText(page) : null), [editor]);
    const counts = countWords(usePageRead(root, read, () => readable(body), sameText, ready));
    const created = note.created && (stampDay(note.created) || note.created);
    return (
      <PanelGroup name="about" title="About" startFolded summary={counts.words > 0 ? `${plural(counts.words, "word")}, ${counts.minutes} min` : undefined}>
        <dl className="kasten-facts">
          <dt>Type</dt>
          <dd>{KINDS[note.kind] ?? note.kind}</dd>
          <dt>Words</dt>
          <dd>{counts.words.toLocaleString()}</dd>
          <dt>Characters</dt>
          <dd>{counts.characters.toLocaleString()}</dd>
          {counts.minutes > 0 && (
            <>
              <dt>Reading time</dt>
              <dd>{counts.minutes} min</dd>
            </>
          )}
          {created && (
            <>
              <dt>Created</dt>
              <dd>{created}</dd>
            </>
          )}
          {Boolean(note.modified) && (
            <>
              <dt>Edited</dt>
              <dd title={new Date(note.modified).toLocaleString()}>{relativeTime(note.modified)}</dd>
            </>
          )}
          <dt>File</dt>
          <dd>
            <FilePath path={note.path} />
          </dd>
        </dl>
      </PanelGroup>
    );
  },
  (was, now) => was.note === now.note && was.root === now.root && was.editor === now.editor && was.ready === now.ready,
);

/** Where the page's file is; a click copies it, and a tick says so. */
function FilePath({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    if (!(await copyOrSay(path, "the path"))) return;
    setCopied(true);
    say("Copied the path");
  };
  // A long path is cut in its folders: the file's own name is what tells it apart.
  const name = path.lastIndexOf("/") + 1;
  return (
    <button type="button" className="kasten-facts-path" title={`${path}: click to copy`} aria-label={`Copy the path ${path}`} onClick={() => void copy()}>
      <span>{path.slice(0, name)}</span>
      <span>{path.slice(name)}</span>
      <Icon name={copied ? "check" : "copy"} className="size-3.5" />
    </button>
  );
}
