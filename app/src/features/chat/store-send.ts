// Sending a message and carrying a paused turn on. A message sent while the
// model works is queued by the backend and waits for the next step; one sent
// when it is idle starts a turn, the question and its answer shown at once.

import { blocksField } from "../widgets/ask/live-blocks";
import { useWorkspace } from "../workspace/store";
import { allowed, capabilitiesOf, pruned } from "./capabilities";
import { chatModelFor, keepModel, learnedEffort, savedSettings } from "./prefs";
import { answersOffline } from "./local-server";
import { excerptsFor } from "./pdf-excerpts";
import { OFFLINE_KEPT } from "./saved-thread";
import { isSet } from "./settings";
import type { ChatState } from "./store";
import { trials } from "./store-learn";
import { bare, type SentAttachment, type Thread } from "./thread";
import { continued, endTurn, queueMessage, sentAlong, startTurn, stillWorking, tookUp, turnStarted } from "./thread-turn";
import type { Excerpt, GenerationSettings } from "./types";

type Get = () => ChatState;
type Update = (id: string, change: (thread: Thread) => Thread) => void;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const holdOffline = (thread: Thread, text: string, attachments: SentAttachment[], from: readonly string[]): Thread => ({ ...thread, offline: [...(thread.offline ?? []), { text, ...(attachments.length ? { attachments } : {}), ...(from.length ? { from: [...from] } : {}) }].slice(0, OFFLINE_KEPT) });

interface Hooks {
  /** Hands streamed text waiting for the next frame to the store. */
  flush(): void;
  toFront(id: string): void;
  /** Takes in the events a thread missed. */
  catchUp(id: string): Promise<void>;
  /** Writes the thread's copy now: a question asked is kept before its answer is. */
  save(id: string): void;
}

/** Whether the computer says it has no connection. */
export const offlineNow = (): boolean => typeof navigator !== "undefined" && navigator.onLine === false;

/** `send`, `continueThread` and `flushOffline` for the store's `get` and `update`. */
export function sendActions(get: Get, update: Update, hooks: Hooks): Pick<ChatState, "send" | "continueThread" | "flushOffline" | "dropOffline"> {
  /** What the model gets of the thread's settings (only what it takes), and the person's say on pictures. */
  async function settingsFor(thread: Thread, provider: string, model: string, id: string, pictures: boolean): Promise<GenerationSettings | undefined> {
    const client = get().ensure();
    const wanted = thread.settings ?? savedSettings(provider, model);
    let settings: GenerationSettings | undefined;
    if (isSet(wanted)) {
      const caps = await capabilitiesOf(client, provider, model);
      const fit = pruned(wanted, allowed(caps, wanted, learnedEffort(provider, model)));
      if (isSet(fit)) settings = fit;
      if (fit.reasoningEffort && caps && !caps.verified && learnedEffort(provider, model) !== "works") trials.set(id, { provider, model });
    }
    return pictures && thread.allowImages ? { ...settings, allowImages: true } : settings;
  }

  return {
    async send(id, text, attachments: SentAttachment[] = [], from: readonly string[] = []) {
      const client = get().ensure();
      const thread = get().threads[id];
      const words = text.trim();
      if (!thread || !words || thread.stopping) return false;
      const choice = chatModelFor(thread, get().providers);
      if (!choice) return false;
      const provider = get().providers?.find((p) => p.name === choice.provider);
      const needsLine = !answersOffline(provider, choice.model);
      // Without a connection it waits here, and goes when the connection is back (`flushOffline`).
      if (needsLine && offlineNow()) {
        update(id, (t) => holdOffline(t, words, attachments, from));
        return true;
      }
      // While the model works, the message waits for its next step and the turn goes on.
      const working = thread.streaming;
      /** The answer made for this message. */
      let answer: string | undefined;
      const byDefault = provider?.model === choice.model;
      const begin = () => {
        update(id, (t) => startTurn(t, words, choice.provider, choice.model, attachments, from, byDefault));
        answer = get().threads[id]?.messages.at(-1)?.id;
        keepModel(choice);
        hooks.toFront(id);
        hooks.save(id);
      };
      if (!working) begin();
      try {
        const settings = await settingsFor(thread, choice.provider, choice.model, id, attachments.some((a) => a.kind === "image"));
        // The pages of a PDF chip are read here: only the window can.
        const excerpts: Excerpt[] = await excerptsFor(thread.context);
        // Writes wait as staged changes unless the person let this thread write directly, or only look.
        const turn = await client.send({
          chat: id,
          provider: choice.provider,
          model: choice.model,
          text: words,
          context: thread.context.map(bare),
          ...(settings ? { settings } : {}),
          ...(excerpts.length ? { excerpts } : {}),
          ...(thread.look ? { writes: "look" as const } : thread.direct ? { writes: "direct" as const } : {}),
          ...blocksField(),
          ...(attachments.length ? { attachments: attachments.map(({ id: kept, name, kind }) => ({ id: kept, name, kind })) } : {}),
          ...(from.length ? { from: [...from] } : {}),
        });
        if (turn.queued) {
          if (!working) {
            // The window thought the model idle: the question and answer made for it go, and the turn it waits for shows again as working.
            update(id, (t) => queueMessage(stillWorking({ ...t, messages: t.messages.slice(0, -2), streaming: false }, turn.turn), words));
            return true;
          }
          update(id, (t) => sentAlong(t, { context: thread.context.map(bare), ...(attachments.length ? { attachments: attachments.map(({ thumb: _thumb, ...rest }) => rest) } : {}), ...(from.length ? { from: [...from] } : {}) }));
          // It waits as a pending bubble. Its events can come before this answer does: it may wait, or be taken up, already.
          const now = get().threads[id];
          if (!now || now.queued?.includes(words) || tookUp(now, words)) return true;
          // Stop caught it on its way: what waited was dropped, so it was not sent.
          if (!now.streaming) return false;
          update(id, (t) => queueMessage(t, words));
          return true;
        }
        // The turn it was sent into had ended already: this one is a turn of its own.
        if (working) begin();
        update(id, (t) => turnStarted(t, turn, answer));
        if (working) await hooks.catchUp(id);
        // Stop pressed before the turn began reached nothing (and may have been given up on since): ask again now.
        const now = get().threads[id];
        const mine = now?.messages.find((m) => m.id === answer);
        if (now?.stopping || (mine?.role === "assistant" && mine.status === "stopped")) await client.stop(id).catch(() => {});
      } catch (err) {
        hooks.flush();
        trials.delete(id);
        if (working) {
          useWorkspace.getState().toast(message(err), "failed");
          return false;
        }
        // The connection went while it was sent: the question is kept to go later, not shown as a failed answer.
        if (needsLine && offlineNow()) {
          update(id, (t) => holdOffline({ ...t, messages: t.messages.slice(0, -2), streaming: false, stopping: false }, words, attachments, from));
          return true;
        }
        // Stopped before it went is no failure: the question stays, to be asked again.
        update(id, (t) => (t.stopping ? endTurn(t, "stopped") : endTurn(t, "error", message(err))));
      }
      return true;
    },

    async flushOffline(only) {
      for (const [id, thread] of Object.entries(get().threads)) {
        const held = thread.offline;
        if (!held?.length) continue;
        // What came back from an earlier run goes only when the person says "Send now".
        if (thread.offlineHeld && only !== id) continue;
        if (only !== undefined && only !== id) continue;
        update(id, (t) => ({ ...t, offline: undefined, offlineHeld: undefined }));
        for (const [i, one] of held.entries()) {
          if (await get().send(id, one.text, one.attachments, one.from)) continue;
          // It did not go: it and what follows wait on.
          update(id, (t) => ({ ...t, offline: [...held.slice(i), ...(t.offline ?? [])] }));
          break;
        }
      }
    },

    dropOffline(id) {
      update(id, (t) => (t.offline ? { ...t, offline: undefined, offlineHeld: undefined } : t));
    },

    async continueThread(id) {
      const client = get().ensure();
      const before = get().threads[id];
      if (!before || before.streaming || !before.pause) return false;
      update(id, continued);
      try {
        const turn = await client.continueTurn(id);
        if (turn) update(id, (t) => turnStarted(t, turn));
        return true;
      } catch (err) {
        hooks.flush();
        // It stays paused, and the person is told why it did not go on.
        update(id, () => before);
        useWorkspace.getState().toast(message(err), "failed");
        return false;
      }
    },
  };
}
