// Whether answers may hold live blocks (Settings → AI → Chat). Off shows a
// block as its text, and no block is offered to be asked for.

import { usePanelPrefs, type LiveBlocks } from "../../chat/panel-prefs";

/** Whether blocks are drawn in answers and can be asked for. */
export const liveBlocks = (): boolean => usePanelPrefs.getState().liveBlocks !== "off";

/** The same, drawn again when the choice changes. */
export const useLiveBlocks = (): boolean => usePanelPrefs((s) => s.liveBlocks !== "off");

/** What a turn says about blocks; nothing for the usual choice, which the model's instructions already are. */
export function blocksField(): { blocks?: LiveBlocks } {
  const { liveBlocks: blocks } = usePanelPrefs.getState();
  return blocks === "automatic" ? {} : { blocks };
}
