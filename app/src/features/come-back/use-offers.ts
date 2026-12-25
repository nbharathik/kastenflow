// When the pages that may belong under a page are looked up and shown: once
// the page has been open and quiet for a moment, never while somebody types,
// and not in a hidden window. (A hidden tab runs no effects, see KeepAlive.)

import { useEffect, useRef, useState, type RefObject } from "react";

import type { NoteMeta, RelatedNote, VaultClient } from "../../lib/vault/types";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { stampOf, useRevision } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { AGAIN_MS, ASKED, OPEN_MS, offers, QUIET_MS, sameOffers, standsUnder, type Offer } from "./belongs";
import { useTurnedDown } from "./turned-down";

/** What the core last answered for a page. */
interface Answer {
  path: string;
  stamp: string;
  at: number;
  alike: readonly RelatedNote[];
}

interface Asks {
  client: VaultClient;
  note: NoteMeta;
  body: BodyStore;
  /** The page's text column: a key anywhere in its page counts. */
  root: RefObject<HTMLElement | null>;
  /** Whether the person is about to press something in the line, which then stays as it is. */
  held: () => boolean;
}

const notesStamp = () => stampOf(useRevision.getState().revision, ["notes"]);

export function useOffers({ client, note, body, root, held }: Asks): readonly Offer[] {
  const [shown, setShown] = useState<readonly Offer[]>([]);
  const answer = useRef<Answer | null>(null);
  const latest = useRef({ note, held });
  latest.current = { note, held };
  const { path } = note;
  const stands = standsUnder(note);

  useEffect(() => {
    if (!stands) return setShown([]);
    useTurnedDown.getState().load();
    let live = true;
    let asking = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let due = Infinity;
    /** Before this nothing is looked up, and nothing comes or goes. */
    let quietFrom = performance.now() + OPEN_MS;

    /** One timer, for whatever comes first; a key pressed while it runs only moves `quietFrom`. */
    const wait = (ms: number) => {
      const at = performance.now() + ms;
      if (at >= due) return;
      if (timer) clearTimeout(timer);
      due = at;
      timer = setTimeout(look, ms);
    };
    const look = () => {
      timer = null;
      due = Infinity;
      const now = performance.now();
      // Coming back to the window starts it again.
      if (!live || asking || document.visibilityState === "hidden") return;
      if (now < quietFrom) return wait(quietFrom - now);
      if (latest.current.held()) return wait(1000);
      const known = answer.current?.path === path ? answer.current : null;
      const fresh = known?.stamp === notesStamp();
      if (known) {
        show(known.alike);
        if (fresh) return;
        const left = known.at + AGAIN_MS - now;
        if (left > 0) return wait(left);
      }
      if (body.get().trim()) ask();
      else show([]);
    };
    const show = (alike: readonly RelatedNote[]) => {
      const next = offers(latest.current.note, body.get(), alike, useWorkspace.getState().notes, useTurnedDown.getState().pairs);
      setShown((was) => (sameOffers(was, next) ? was : next));
    };
    const ask = () => {
      asking = true;
      const stamp = notesStamp();
      const done = (alike: readonly RelatedNote[]) => {
        answer.current = { path, stamp, at: performance.now(), alike };
        asking = false;
        // Typed in meanwhile, it waits like everything else.
        if (live) look();
      };
      // Nobody asked for it, so a failure offers nothing; it is asked again once notes changed.
      client.related(path, ASKED).then(done, () => done([]));
    };

    const onKey = (event: Event) => {
      const page = root.current?.closest(".kasten-page") ?? root.current;
      if (page && event.target instanceof Node && page.contains(event.target)) rest();
    };
    /** Something was written: wait for quiet, then see whether what is offered still holds. */
    const rest = () => {
      quietFrom = performance.now() + QUIET_MS;
      wait(QUIET_MS);
    };
    const onVisible = () => document.visibilityState !== "hidden" && wait(OPEN_MS);

    wait(OPEN_MS);
    // `input` is what comes without a key: dictation, a paste from the menu.
    for (const name of ["keydown", "input"]) document.addEventListener(name, onKey, true);
    document.addEventListener("visibilitychange", onVisible);
    const stops = [body.subscribe(rest), useRevision.subscribe((now, was) => stampOf(now.revision, ["notes"]) !== stampOf(was.revision, ["notes"]) && wait(OPEN_MS))];
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      for (const name of ["keydown", "input"]) document.removeEventListener(name, onKey, true);
      document.removeEventListener("visibilitychange", onVisible);
      for (const stop of stops) stop();
    };
  }, [client, path, stands, body, root]);

  return shown;
}
