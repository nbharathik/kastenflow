// Whether the round AI button is in sight, which opens the mini chat. It steps
// aside where it would be in the way: in a deck and in front of the Chat view,
// which have a chat in them, beside a page's own AI panel, over a web page,
// under a main chat that stands over the page, while something is presented
// and in focus mode. The button at the top right then speaks for all chats.

import { useShell } from "../../lib/store";
import { useShowing } from "../browser/show";
import { useWebInView } from "../browser/web-in-view";
import { useWorkspace } from "../workspace/store";
import { useFront } from "./front";
import { activePlace } from "./open-pages";
import { usePanelPrefs } from "./panel-prefs";
import { usePanels } from "./panels/state";

export function useRoundButton(): boolean {
  const on = usePanelPrefs((s) => s.button);
  const web = useWebInView();
  const open = useShell((s) => s.miniOpen);
  const mainOpen = useShell((s) => s.chatOpen);
  const focusMode = useShell((s) => s.focusMode);
  const presenting = useShowing((s) => s.count > 0);
  const inView = useWorkspace((s) => activePlace(s)?.view === "chat");
  const deck = useWorkspace((s) => activePlace(s)?.view === "slides" && Boolean(activePlace(s)?.path));
  const panel = usePanels((s) => s.list.length > 0);
  // With the whole foot of a very narrow window for itself, the mini chat has a button of its own to fold it, and this one would stand on its Send.
  const sheet = useFront((s) => s.sheet);
  const over = useFront((s) => s.over);
  return on && !web && !focusMode && !presenting && !inView && !(mainOpen && over) && !(open ? sheet : deck || panel);
}
