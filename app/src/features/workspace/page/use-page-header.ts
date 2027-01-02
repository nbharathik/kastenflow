// The page's title and header keys while they are being typed, and what
// the session does with them before it writes, closes or reloads.

import { useEffect, useRef, useState, type RefObject } from "react";

import type { PageEditorHandle } from "../../pages/editor/PageEditor";
import { readPageMeta, type MetaKey, type PageMeta } from "../../pages/page/page-meta";
import { titleAndText, type Clip } from "../../pages/page/title-paste";
import { setPagePass } from "./open-page";
import type { PageSession } from "./page-session";
import type { LoadedNote } from "./use-note-session";
import { titleSettled, typeTitle, useTypedTitles } from "./typed-title";
import { rememberHeader } from "./value-steps";

export function usePageHeader(loaded: LoadedNote, session: PageSession, journal: boolean, editor: RefObject<PageEditorHandle | null>, editorReady: number) {
  const [header, setHeader] = useState<PageMeta>(() => readPageMeta(loaded.prefix));
  const committed = useRef(header.title);
  const typedTitle = useRef(header.title);
  // Its file changed elsewhere, and the page goes on: what is not being written here is as the file says it now.
  const shown = useRef(loaded.prefix);
  useEffect(() => {
    if (shown.current === loaded.prefix) return;
    shown.current = loaded.prefix;
    const now = readPageMeta(loaded.prefix);
    const typing = session.typedTitle !== null || typedTitle.current.trim() !== committed.current.trim();
    if (!typing) committed.current = typedTitle.current = now.title;
    setHeader((h) => ({ title: typing ? h.title : now.title, icon: session.holds("icon") ? h.icon : now.icon, cover: session.holds("cover") ? h.cover : now.cover }));
  }, [loaded.prefix, session]);
  // A page just made starts in its title. One that is read again (its tab is shown again) leaves the focus alone.
  const [freshPage] = useState(() => loaded.keep === null && !loaded.body.trim() && !header.title.trim());

  const onHeader = (key: MetaKey, value: string | null) => {
    setHeader((h) => ({ ...h, [key]: value ?? "" }));
    if (key === "title") {
      typedTitle.current = value ?? "";
      typeTitle(session, typedTitle.current);
    } else {
      rememberHeader(key, header[key], value ?? "", typedTitle.current, () => session.path);
      session.editHeader(key, value);
    }
  };
  // What was typed, not what is drawn: a paste goes on in the page before the title is drawn again.
  const onTitleDone = () => {
    const title = typedTitle.current.trim();
    if (!title) return setHeader((h) => ({ ...h, title: committed.current }));
    const { typed } = useTypedTitles.getState();
    if (title !== committed.current) {
      committed.current = title;
      session.rename(title);
    } else if (!session.busy) return titleSettled(session, typed);
    // The tab and the sidebar go on with what was typed until the vault has it.
    void session.flush().then(() => titleSettled(session, typed));
  };

  const onTitlePaste = (clip: Clip, whole: boolean) => {
    const page = editor.current;
    const split = page && titleAndText(clip, whole);
    if (!split) return false;
    if (split.title !== null) onHeader("title", split.title);
    page.pasteAtStart(split.rest);
    return true;
  };

  // Before the session writes, closes or reloads: the editor's last moments
  // of typing, and a title typed but never left (a closing page has no blur).
  useEffect(() => {
    setPagePass(session, () => {
      editor.current?.flush();
      const title = typedTitle.current.trim();
      if (journal || !title || title === committed.current) return;
      committed.current = title;
      session.rename(title);
    });
    return () => setPagePass(session, null);
  }, [session, journal]);

  // A page that is left while its title is typed: the same, once that is written.
  useEffect(
    () => () => {
      const { typed } = useTypedTitles.getState();
      if (typed?.session === session) void session.flush().then(() => titleSettled(session, typed));
    },
    [session],
  );

  // Enter in the title of a page whose editor is still loading: the text takes the keyboard once it is there,
  // if the title still has it.
  const entering = useRef<{ title: Element | null; write: boolean } | null>(null);
  const onEnterBody = (write: boolean) => {
    if (editor.current) editor.current.focusStart(write);
    else entering.current = { title: document.activeElement, write };
  };
  useEffect(() => {
    if (!editor.current || !entering.current) return;
    if (document.activeElement === entering.current.title) editor.current.focusStart(entering.current.write);
    entering.current = null;
  }, [editor, editorReady]);

  return { header, freshPage, onEnterBody, onHeader, onTitleDone, onTitlePaste };
}
