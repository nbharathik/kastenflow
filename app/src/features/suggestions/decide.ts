// Keeping and leaving out what an agent suggests. What the person decided
// shows at once; the vault follows, one decision after another, since each
// builds on the page as the one before left it. One that fails is put back as
// it was, and says why.
//
// A proposal is decided by the core (`settleProposalPart`: the page written as
// the agent's change, approved by the person, and the rest left waiting). A
// change that was held back in this window is written by the window.

import type { VaultClient } from "../../lib/vault/types";
import type { TextChange, TextChanges } from "../changes/text-changes";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { message, useReview } from "../review/store";
import { count } from "../review/words";
import { flushPath, takeIn } from "../workspace/page/open-page";
import { reloadLists } from "../workspace/reload";
import { useWorkspace } from "../workspace/store";
import { takeBack } from "../workspace/take-back";
import type { UndoNotice } from "../workspace/notices";
import { fitted, keeping, leaving, sameChange, type Fitted, type Step } from "./fit";
import { latest, setDecided, setWaiting, type Suggestion } from "./store";

/** A change as the person saw it: `was` is the drawing it was in. */
export interface Picked {
  change: TextChange;
  was: TextChanges;
}

let line: Promise<unknown> = Promise.resolve();
/** Decisions on their way, by suggestion: until the last of them is made, what the person decided stands over what the vault says. */
const onTheWay = new Map<string, number>();

const bodyOf = (text: string) => splitFrontmatter(text).body;
const say = (...how: Parameters<ReturnType<typeof useWorkspace.getState>["toast"]>) => useWorkspace.getState().toast(...how);
const NO_LONGER = "The page changed there since, so this change no longer fits";

/** Runs one decision after those before it. Answers whether it was made. */
function inLine(id: string, what: string, work: (client: VaultClient) => Promise<void>): Promise<boolean> {
  onTheWay.set(id, (onTheWay.get(id) ?? 0) + 1);
  const mine = line.then(async () => {
    let worked = false;
    try {
      const { client } = useWorkspace.getState();
      // Decided by the one before: there is nothing more to do.
      if (client && latest(id)) await work(client);
      worked = client !== null;
    } catch (err) {
      setDecided(id, null);
      say(`Could not ${what}: ${message(err)}`, "failed");
    }
    const left = onTheWay.get(id)! - 1;
    if (left > 0) onTheWay.set(id, left);
    else {
      onTheWay.delete(id);
      setDecided(id, null);
      void useReview.getState().refresh();
    }
    return worked;
  });
  line = mine;
  return mine;
}

interface Done {
  path: string;
  /** The page's text before and after; the same when nothing was kept. */
  base: string;
  body: string;
  commit: string | null;
  decision: string | null;
}

/** Takes one step with a suggestion as it stands now, on the page as it is in the file. */
async function step(client: VaultClient, id: string, next: (fit: Fitted) => Step | null): Promise<Done> {
  const now = latest(id);
  if (!now) throw new Error("It was decided already");
  await flushPath(now.path);
  const note = await client.read(now.path);
  const { path } = note.meta;
  const base = bodyOf(note.text);
  const chosen = next(fitted(now, base));
  if (!chosen) throw new Error(NO_LONGER);
  const { body, rest } = chosen;
  if (now.kind === "waiting") {
    if (body !== null) {
      const saved = await client.saveBody(path, body, note.hash);
      if (saved.status === "conflict") throw new Error(NO_LONGER);
      takeIn(saved.note);
    }
    setWaiting(id, rest === null ? null : { ...now, before: body ?? base, after: rest });
    return { path, base, body: body ?? base, commit: null, decision: null };
  }
  const done = await client.settleProposalPart(id, { base, body, rest });
  if (done.note) takeIn(done.note);
  useReview.getState().put(id, done.waits);
  if (onTheWay.get(id)! > 1 && done.waits) setDecided(id, { before: done.waits.before!, after: done.waits.after! });
  return { path, base, body: body ?? base, commit: done.commit, decision: done.decision };
}

/** The way back from a decision, where the vault keeps a history: the page's words, and the change waiting again. */
function wayBack(client: VaultClient, { path, commit, decision }: Done, said: string): UndoNotice | undefined {
  if (!commit && !decision) return undefined;
  return {
    label: "Undo",
    run: async (tell) => {
      await flushPath(path);
      if (commit) {
        await takeBack(client, commit);
        takeIn(await client.read(path));
      }
      // More of it was decided since: the words are back all the same, and the change is not offered a second time.
      if (decision) await takeBack(client, decision).catch((err: unknown) => (commit ? undefined : Promise.reject(err)));
      await useReview.getState().refresh();
      if (commit) await reloadLists();
      tell(said);
      return true;
    },
  };
}

/** The same for a change held back in this window, which no commit is about. */
const wayBackHere = (client: VaultClient, { path, base, body }: Done, was: Suggestion): UndoNotice => ({
  label: "Undo",
  run: async (tell) => {
    await flushPath(path);
    const note = await client.read(path);
    if (bodyOf(note.text) !== body) throw new Error("The page changed since");
    if (base !== body) takeIn((await client.saveBody(path, base, note.hash)).note);
    setWaiting(was.id, was);
    tell("The change waits again");
    return true;
  },
});

/** Keeps one change of a suggestion, or (null) all that fit. */
export function keep(id: string, picked: Picked | null): Promise<boolean> {
  return inLine(id, "keep it", async (client) => {
    const was = latest(id);
    let [kept, apart] = [0, 0];
    const done = await step(client, id, (fit) => {
      const change = picked && sameChange(fit.all, picked.change, picked.was);
      if (change === undefined || fit.all.changes.length === 0) return null;
      [kept, apart] = change ? [1, 0] : [fit.all.changes.length, fit.apart];
      return keeping(fit, change);
    });
    const left = apart > 0 ? `; ${apart === 1 ? "one is" : `${apart} are`} to words you changed since` : "";
    say(`Kept ${kept === 1 ? "the change" : count(kept, "change")}${left}`, was?.kind === "waiting" ? wayBackHere(client, done, was) : wayBack(client, done, "The change waits again"));
  });
}

/** Leaves one change out, or (null) the whole suggestion; `now` is the page's text as it is drawn. */
export function leaveOut(id: string, picked: Picked | null, now: string): Promise<boolean> {
  const was = latest(id);
  if (!was) return Promise.resolve(false);
  const rest = picked ? without(was, picked, now) : null;
  const said = picked ? "Left the change out" : "Left the changes out";
  if (was.kind === "waiting") {
    setWaiting(id, rest === null ? null : { ...was, before: now, after: rest });
    say(said, { label: "Undo", run: () => (setWaiting(id, was), true) });
    return Promise.resolve(true);
  }
  // Gone at once: with the same text on both sides nothing is left to show.
  setDecided(id, { before: now, after: rest ?? now });
  return inLine(id, "leave it out", async (client) => {
    const done = await step(client, id, ({ all, apart, whole }) => ({ body: null, rest: rest === null || (all.changes.length === 0 && apart === 0) ? null : whole }));
    say(said, wayBack(client, done, picked ? "The change waits again" : "The changes wait again"));
  });
}

/** Lets go of the changes that no longer fit the page; the others go on waiting. */
export function leaveOutApart(id: string): Promise<boolean> {
  return inLine(id, "leave out what no longer fits", async (client) => {
    const done = await step(client, id, ({ all }) => ({ body: null, rest: all.changes.length > 0 ? all.after : null }));
    say("Left out what no longer fits", wayBack(client, done, "The changes wait again"));
  });
}

/** What a suggestion asks for without one of its changes; null when that was all. */
function without(one: Suggestion, picked: Picked, now: string): string | null {
  const fit = fitted(one, now);
  const change = sameChange(fit.all, picked.change, picked.was);
  return change ? leaving(fit, change).rest : fit.whole;
}
