// The top of the popup: how the clips went that were sent since it was last
// open, and those that still wait in this browser, each with why and with what
// can be done about it.

import { h } from "./dom.js";
import { noticeLine, type PopupEnv } from "./popup-env.js";
import { changeClip, dropClip, takeResults, titleOf, waitingClips, type Clip, type Result } from "./waiting.js";

/** The most lines on how clips went; the rest is a number. */
const MOST_LINES = 4;

/** The part above the form: one for as long as the popup is open, whatever is shown below it. */
export interface News {
  element: HTMLElement;
  /** The clips made in the form, which says itself how they go. */
  mine: Set<string>;
  /** Says what there is to say, sends what waits, and says how that went. */
  refresh(): Promise<void>;
}

export function newsOf(env: PopupEnv): News {
  const element = h("div", {});
  const mine = new Set<string>();
  let told: Result[] = [];
  const draw = async (): Promise<number> => {
    // What went wrong comes first.
    told = [...told, ...(await takeResults(env.storage, mine))].sort((a, b) => Number(a.ok) - Number(b.ok));
    const clips = (await waitingClips(env.storage)).filter(({ id }) => !mine.has(id));
    const lines = told.slice(0, MOST_LINES).map(({ ok, text }) => noticeLine({ text, bad: !ok })!);
    if (told.length > lines.length) lines.push(h("p", { class: "hint" }, `And ${told.length - lines.length} more.`));
    const focused = element.contains(document.activeElement);
    element.replaceChildren(...lines, ...(clips.length > 0 ? [waitingList(clips, changed, env)] : []));
    // The button in focus went with its line: the next one takes over, or the form's own.
    if (focused) (element.querySelector<HTMLElement>("button") ?? document.querySelector<HTMLElement>("button.primary:not([hidden])"))?.focus();
    return clips.length;
  };
  const send = async () => {
    await env.sendWaiting().catch(() => {});
    await draw();
  };
  const changed = async (change: Promise<void>) => {
    await change;
    await draw();
    await send();
  };
  return {
    element,
    mine,
    refresh: async () => {
      if ((await draw()) > 0) await send();
    },
  };
}

function waitingList(clips: readonly Clip[], changed: (change: Promise<void>) => Promise<void>, { storage }: PopupEnv): HTMLElement {
  const goOn = (clip: Clip) => changeClip(storage, clip.id, ({ held, why: _said, slow: _slow, ...rest }) => ({ ...rest, request: held === "saved" ? { ...rest.request, again: true } : rest.request }));
  const row = (clip: Clip) => {
    const title = titleOf(clip);
    const button = (label: string, name: string, act: () => Promise<void>) => h("button", { type: "button", class: "quiet", "aria-label": `${name}: ${title}`, onclick: () => void changed(act()) }, label);
    return h(
      "li",
      {},
      h("strong", {}, title),
      clip.why ? h("span", { class: "hint" }, clip.held === "saved" ? `${clip.why}. Nothing was sent.` : clip.why) : null,
      h(
        "span",
        { class: "actions" },
        clip.held === "saved" ? button("Save another snapshot", "Save another snapshot", () => goOn(clip)) : clip.held ? button("Try again", "Try again", () => goOn(clip)) : null,
        button("Remove", "Remove from this browser", () => dropClip(storage, clip.id)),
      ),
    );
  };
  return h("section", { class: "waiting", "aria-label": "Waiting in this browser" }, h("p", {}, clips.length === 1 ? "One clip waits in this browser for KastenFlow:" : `${clips.length} clips wait in this browser for KastenFlow:`), h("ul", {}, ...clips.map(row)));
}
