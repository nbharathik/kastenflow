import { type JSX, useEffect, useState } from "react";

import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { useEditorValue } from "../useEditor.ts";
import { type BrandKit, markOf } from "./brand.ts";
import { followedMark } from "./following.ts";
import { projectKit, takeProjectLook } from "./project-look.ts";
import "../clipboard/look-bar.css";

const LATER = "ks-look-later";

/** The looks a person put off, by deck: each is offered once, not at every opening. */
function putOff(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LATER) ?? "{}") as Record<string, string>;
  } catch {
    // Not kept here, or not readable: the look is offered again.
    return {};
  }
}

/** The project's kit, when its look is another than the one the deck took. Read when the deck opens and when the window is come back to. */
function useNewLook(session: EditorSession): [BrandKit | null, () => void] {
  const mark = useEditorValue(session, (state) => followedMark(state.deck.theme));
  const [kit, setKit] = useState<BrandKit | null>(null);
  useEffect(() => {
    let live = true;
    const look = () => {
      if (document.visibilityState === "hidden") return;
      // A kit that cannot be read offers nothing; the brand kit's own dialog says what is wrong with it.
      projectKit(session).then((found) => live && setKit(found), () => {});
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [session, mark]);
  const fresh = kit && mark !== null && markOf(kit) !== mark && putOff()[session.deck.id] !== markOf(kit) ? kit : null;
  const later = () => {
    if (kit) {
      try {
        localStorage.setItem(LATER, JSON.stringify({ ...putOff(), [session.deck.id]: markOf(kit) }));
      } catch {
        // Not kept: it is offered again the next time.
      }
    }
    setKit(null);
  };
  return [fresh, later];
}

/** One quiet line for a deck that follows its project's look, when the project has a new one. Nothing changes until it is taken. */
export function NewLookBar({ session }: { session: EditorSession }): JSX.Element | null {
  const [kit, later] = useNewLook(session);
  if (!kit) return null;
  const take = () => {
    if (takeProjectLook(session, kit)) session.host.notify?.("The deck has the project's new look. Undo takes it back.");
  };
  return (
    <div className="ks-look-bar is-line" role="status">
      <span>{`“${session.host.brand?.project}” has a new look.`}</span>
      <TextButton onClick={take}>Use it here</TextButton>
      <TextButton onClick={later}>Not now</TextButton>
    </div>
  );
}
