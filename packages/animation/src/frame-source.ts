// Where the page of an animation's frame comes from. It stands alone, so that a window can say so when it starts without loading
// anything else of the animations: the player, the parser and the library come when the first animation is near.

/** Gives the frame its page. What it gives back is called when the frame ends. */
export type FrameSource = (frame: HTMLIFrameElement) => void | (() => void);

/** The page is written into the frame. */
const written: FrameSource = (frame) => {
  let ended = false;
  void import("./runner-source").then(({ runnerPage }) => {
    if (!ended) frame.srcdoc = runnerPage();
  });
  return () => {
    ended = true;
  };
};

let source = written;
/** The app sets one that uses its own closed scheme, since its window lets no written page run a script. */
export const setFrameSource = (next: FrameSource): void => {
  source = next;
};
export const giveSource: FrameSource = (frame) => source(frame);
