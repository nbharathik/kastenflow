// Sending the clips that wait, one after the other, the oldest first; and what
// became of each, in words. Kasten knows a clip by its id: one that is sent again
// because its answer was never heard is not kept twice.

import { Kasten, KastenError } from "./client.js";
import type { Fetch, StorageArea } from "./env.js";
import type { Settings } from "./model.js";
import { forgetPairing, loadSettings } from "./settings.js";
import { changeClip, dropClip, tell, titleOf, waitingClips, type Clip } from "./waiting.js";

/** What sending needs of the browser. */
export interface SendEnv {
  storage: StorageArea;
  send: Fetch;
}

/** What became of a clip. */
export interface Outcome {
  /** Kasten has it; it waits to be sent again; its page is saved already and nothing was written; or Kasten cannot keep it. */
  kind: "sent" | "waits" | "saved" | "refused";
  text: string;
  /** Nobody is there to take it (Kasten is closed, off or not paired), so no other clip can go either. */
  away?: boolean;
  /** Kasten is there, but took too long over this one. */
  slow?: boolean;
  /** This browser has to be paired first. */
  unpaired?: boolean;
}

export const NOT_PAIRED = "This browser is not paired with KastenFlow yet.";
export const TOO_OLD = "This KastenFlow is too old to take a note. Update it, and the clip goes with its note.";

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const sentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Sends one clip. One that cannot go where it was meant to (a project or a page that is gone by now) goes to the Inbox. */
export async function sendClip(env: SendEnv, clip: Clip): Promise<Outcome> {
  const settings = await loadSettings(env.storage);
  if (!settings.token) return { kind: "waits", text: NOT_PAIRED, away: true, unpaired: true };
  const first = await attempt(env, settings, clip);
  if (first.kind !== "refused" || (clip.request.target?.kind ?? "inbox") === "inbox") return first;
  const second = await attempt(env, settings, { ...clip, request: { ...clip.request, target: { kind: "inbox" } }, note: [clip.note, `${first.text}, so it went to your Inbox.`].filter(Boolean).join(" ") });
  // Refused there as well: it is the clip, and the first answer says why.
  return second.kind === "refused" ? first : second;
}

async function attempt(env: SendEnv, settings: Settings, clip: Clip): Promise<Outcome> {
  try {
    const saved = await new Kasten(settings.port, settings.token, env.send).capture(clip.request, clip.id);
    if (clip.request.pdf) return { kind: "sent", text: saved.already ? `Already in KastenFlow: ${saved.title}` : `Kept in ${saved.place}: ${saved.title}` };
    return { kind: "sent", text: `Sent to ${saved.place}: ${saved.title}${clip.note ? `. ${clip.note}` : ""}` };
  } catch (error) {
    const text = words(error);
    if (!(error instanceof KastenError)) return { kind: "waits", text };
    switch (error.trouble) {
      case "unpaired":
        // A token Kasten does not know is of no use: the popup asks to pair again.
        await forgetPairing(env.storage).catch(() => {});
        return { kind: "waits", text, away: true, unpaired: true };
      case "closed":
      case "off":
      case "busy":
      case "old":
      case "unknown":
        return { kind: "waits", text, away: true };
      case "slow":
        return { kind: "waits", text, slow: true };
      case "saved":
        return { kind: "saved", text: `${text}${error.existing[0] ? ` as “${error.existing[0].title}”` : ""}` };
      case "invalid":
        // A KastenFlow from before notes turns the whole clip away. It waits for a newer one, so the note is not lost.
        if (clip.request.note !== undefined && text.includes("unknown field `note`")) return { kind: "waits", text: TOO_OLD };
        return { kind: "refused", text };
      case "too-big":
        return { kind: "refused", text };
      default:
        return { kind: "waits", text };
    }
  }
}

/** Notes what became of a clip that was kept. */
async function settle(storage: StorageArea, clip: Clip, outcome: Outcome): Promise<void> {
  if (outcome.kind === "sent") {
    // Told before it is taken out: stopped between the two, it is sent again and Kasten knows it.
    await tell(storage, clip.id, true, outcome.text);
    return dropClip(storage, clip.id);
  }
  if (outcome.kind === "saved" && !clip.part && clip.request.note === undefined) {
    // The page is there: another snapshot of it is made only when asked for. (A note is not there yet, so its clip stays.)
    await tell(storage, clip.id, false, `${outcome.text}. Nothing was sent: open the extension on that page to save another snapshot.`);
    return dropClip(storage, clip.id);
  }
  // Too slow twice: it is set aside for the person to say, so that it does not hold up the others each time.
  if (outcome.slow) return changeClip(storage, clip.id, (now) => (now.slow ? { ...now, why: `${sentence(outcome.text)} It is not tried again by itself.`, held: "refused" } : { ...now, why: outcome.text, slow: true }));
  if (outcome.kind !== "waits") return changeClip(storage, clip.id, (now) => ({ ...now, why: outcome.text, held: outcome.kind === "saved" ? "saved" : "refused" }));
  if (!outcome.away && clip.why !== outcome.text) await changeClip(storage, clip.id, (now) => ({ ...now, why: outcome.text }));
}

/** Sends every clip that waits, and says what became of each by its id. When nobody is there to take one, the ones after it are left for later. */
export async function sendWaiting(env: SendEnv): Promise<Record<string, Outcome>> {
  const out: Record<string, Outcome> = {};
  let away: Outcome | null = null;
  for (const clip of await waitingClips(env.storage)) {
    if (clip.held) continue;
    const outcome: Outcome = away ?? (await sendClip(env, clip));
    out[clip.id] = outcome;
    if (away) continue;
    await settle(env.storage, clip, outcome);
    if (outcome.away) away = outcome;
  }
  return out;
}

/** When a clip goes that did not go now. */
const waits = (clip: Clip, unpaired = false): string => `“${titleOf(clip)}” waits in this browser. It is sent ${unpaired ? "once the browser is paired" : "with your next clip, when you open this popup, or when the browser starts"}.`;

/** The same, after why it did not go; `said` says that the reason was told already. */
export const waitsText = (clip: Clip, { text, away, unpaired }: Outcome, said = false): string => `${said && away && !unpaired ? "" : `${sentence(text)} `}${waits(clip, unpaired)}`;
