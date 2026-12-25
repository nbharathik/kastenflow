import type { JSX } from "react";

import { nameOfPath } from "../../pages/follow.ts";
import { openPage, pageOfSlide } from "../../pages/open.ts";
import type { EditorSession } from "../session/session.ts";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";

/** At the end of the strip over the notes: the page this slide came from, one press away, and a link to a page put into the notes. */
export function NoteTools({ session, slideId, onLink }: { session: EditorSession; slideId: string; onLink(): void }): JSX.Element | null {
  const { host } = session;
  const slide = useEditorValue(session, (state) => state.deck.slides.find((one) => one.id === slideId));
  const page = host.openPage && slide ? pageOfSlide(slide) : null;
  const name = page ? (page.title ?? nameOfPath(page.path)) : "";
  if (!page && !host.pickPage) return null;
  return (
    <div className="ks-notes-tools">
      {page ? (
        <button type="button" className="ks-btn" aria-label={`Open the page this slide came from: ${name}`} data-tip="Open the page this slide came from" onClick={() => openPage(host, page.path, page.section)}>
          <Icon name="file-text" size={14} />
          <span className="ks-notes-from">From {name}</span>
        </button>
      ) : null}
      {host.pickPage ? (
        // The notes keep their selection while it is pressed: the words picked become the link.
        <button type="button" className="ks-btn" aria-label="Link a page in the notes" data-tip="Link a page (Ctrl+K)" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={onLink}>
          <Icon name="link" size={14} />
        </button>
      ) : null}
    </div>
  );
}
