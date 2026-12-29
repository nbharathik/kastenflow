import { showing } from "../browser/show";

/** Whether a deck, a page or a whiteboard is being presented: nothing of the app's own comes over it. */
export const presenting = (): boolean => showing() || document.querySelector(".kasten-present, .kasten-present-hud") !== null;
