// The list that is always true: what stands between the deck and a talk, kept in step with the deck while somebody looks at it. Lint does
// the checking of the slides; this adds what the host knows (pictures, pages, rehearsals), tries the fixes, and tells the panel. All of it is
// done after a quiet moment, in the browser's idle time, one slide at a time, and stops when the panel closes or its tab is hidden.

import type { Slide, Theme } from "@kasten-slides/wasm";

import type { RehearsalRecord } from "../../present/rehearsal.ts";
import { type LintService, type Scheduler, lintOf, pageScheduler } from "../lint/service.ts";
import { reachByFetch } from "../preflight/preflight.ts";
import { isRemote } from "../preflight/scan.ts";
import { rehearsalsOf } from "../rehearsal-host.ts";
import type { EditorSession } from "../session/session.ts";
import { FIXABLE, fixFor } from "./fixes.ts";
import type { Finding } from "./kinds.ts";
import { readLeft, writeLeft } from "./left.ts";
import { type PictureFact, lookAtPicture } from "./pictures.ts";
import { type Scan, findingsOf, scanSlide, scanTheme } from "./rules.ts";
import type { Operations } from "./scratch.ts";
import { talkTime } from "./talk-time.ts";

export interface BeforeSnapshot {
  /** What there is to look at, in the order of the deck; without what the person left. */
  readonly findings: readonly Finding[];
  /** The keys of those that Fix puts right. */
  readonly fixable: ReadonlySet<string>;
  /** Whether every slide was looked at; until then nothing is said to be well. */
  readonly looked: boolean;
  /** The sizes of words are the engine's estimate: this page could not measure them. */
  readonly estimated: boolean;
  /** About how long the talk takes; null when no slide is shown. */
  readonly time: string | null;
  /** How many of the findings there are were left as they are. */
  readonly left: number;
  /** The web addresses of the deck that nobody asked about yet, and whether they are being looked at. */
  readonly web: { readonly waiting: number; readonly looking: boolean };
}

export interface BeforeOptions {
  scheduler?: Scheduler;
  lint?: LintService;
  look?: (path: string, doubted: boolean) => Promise<PictureFact>;
  reach?: (address: string) => Promise<boolean>;
}

/** Quiet after a change before the list is worked out again. */
const DELAY = 400;
/** Stop working when less than this many milliseconds of idle time remain. */
const LEAST_LEFT_MS = 4;
/** How many pictures or addresses are asked about at once. */
const AT_ONCE = 4;

const EMPTY: BeforeSnapshot = { findings: [], fixable: new Set(), looked: false, estimated: false, time: null, left: 0, web: { waiting: 0, looking: false } };

export class BeforeList {
  private readonly scheduler: Scheduler;
  private readonly lint: LintService;
  private readonly look: (path: string, doubted: boolean) => Promise<PictureFact>;
  private readonly reach: (address: string) => Promise<boolean>;
  private readonly listeners = new Set<() => void>();
  private snapshot: BeforeSnapshot = EMPTY;
  private holders = 0;
  private stops: (() => void)[] = [];
  private cancelTimer: (() => void) | null = null;
  private cancelIdle: (() => void) | null = null;
  private readonly scans = new WeakMap<Slide | Theme, Scan>();
  private readonly pictures = new Map<string, PictureFact>();
  private readonly asking = new Set<string>();
  /** Pictures the host lists no more: it is asked whether it holds the file. */
  private readonly doubted = new Set<string>();
  private pages: ReadonlySet<string> | null = null;
  private readonly web = new Map<string, boolean>();
  private looking = false;
  private runs: readonly RehearsalRecord[] = [];
  /** What came of trying the fix of a finding, for as long as its slide and the theme are the same. */
  private readonly tried = new Map<string, { slide: Slide; theme: Theme; operations: Operations | null }>();
  /** Findings that were just put right, with the slide as it was after: they are gone before lint has looked again. */
  private readonly done = new Map<string, Slide>();
  private left: ReadonlySet<string>;
  /** Something the list is made of changed since it was last made. */
  private stale = true;

  constructor(
    private readonly session: EditorSession,
    options: BeforeOptions = {},
  ) {
    this.scheduler = options.scheduler ?? pageScheduler;
    this.lint = options.lint ?? lintOf(session);
    this.look = options.look ?? ((path, doubted) => lookAtPicture(session.host, path, doubted));
    this.reach = options.reach ?? reachByFetch;
    this.left = readLeft(session.deck.id);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): BeforeSnapshot => this.snapshot;

  /** Keeps the list in step for as long as the answer is wanted; the result lets go, once. */
  retain(): () => void {
    this.holders += 1;
    if (this.holders === 1) this.start();
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.holders -= 1;
      if (this.holders === 0) this.stop();
    };
  }

  private start(): void {
    const { host } = this.session;
    let deck = this.session.deck;
    this.stops = [
      this.lint.retain(),
      this.lint.subscribe(() => this.renew(0)),
      this.session.subscribe(() => {
        if (this.session.deck === deck) return;
        deck = this.session.deck;
        this.renew();
      }),
      host.watchPages?.(() => this.askHost()) ?? (() => {}),
      host.watchImages?.(() => this.askImages()) ?? (() => {}),
    ];
    this.askImages();
    this.askHost();
    this.renew(0);
  }

  private stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.cancelTimer?.();
    this.cancelIdle?.();
    this.cancelTimer = this.cancelIdle = null;
  }

  /** Pictures came or went: those that were gone are looked at again, and those the host lists no more are asked about, as the browser may still show them from memory. */
  private askImages(): void {
    for (const [path, fact] of this.pictures) if (!fact.there) this.pictures.delete(path);
    this.renew();
    const held = this.pictures.size > 0 ? this.session.host.images?.() : undefined;
    held?.then(
      (images) => {
        const paths = new Set(images.map((image) => image.path));
        for (const path of [...this.pictures.keys()]) {
          if (paths.has(path)) continue;
          this.pictures.delete(path);
          this.doubted.add(path);
        }
        this.renew(0);
      },
      () => {
        // A list that cannot be read says nothing about any picture.
      },
    );
  }

  /** The pages the host has, and the rehearsals it kept. What it cannot say is not found fault with. */
  private askHost(): void {
    const { host, deck } = this.session;
    host.listPages?.().then(
      (pages) => {
        this.pages = new Set(pages.flatMap((page) => [page.path, ...(page.id ? [page.id] : [])]));
        this.renew(0);
      },
      () => {
        this.pages = null;
      },
    );
    this.askRuns(deck.id);
  }

  private askRuns(deckId: string): void {
    rehearsalsOf(this.session.host).list(deckId).then(
      (runs) => {
        if (runs.length === this.runs.length && runs.at(-1)?.at === this.runs.at(-1)?.at) return;
        this.runs = runs;
        this.renew(0);
      },
      () => {
        // Without them the time is a guess, and says so.
      },
    );
  }

  // ---- working it out

  private renew(delay = DELAY): void {
    this.stale = true;
    if (this.holders === 0) return;
    this.cancelTimer?.();
    this.cancelTimer = this.scheduler.after(delay, () => {
      this.cancelTimer = null;
      this.goOn();
    });
  }

  private goOn(): void {
    if (this.holders === 0 || this.cancelIdle || this.session.ended) return;
    this.cancelIdle = this.scheduler.idle((left) => {
      this.cancelIdle = null;
      if (this.session.ended) return;
      while (this.step()) {
        if (left() < LEAST_LEFT_MS) return this.goOn();
      }
    });
  }

  /** Does one small piece of the work, a slide at most; false when there is none left. */
  private step(): boolean {
    const { deck } = this.session;
    if (!this.scans.has(deck.theme)) {
      this.scans.set(deck.theme, scanTheme(deck.theme));
      return true;
    }
    const unread = deck.slides.find((slide) => !this.scans.has(slide));
    if (unread) {
      this.scans.set(unread, scanSlide(unread));
      return true;
    }
    if (this.stale) {
      this.stale = false;
      this.make();
      this.askPictures();
      return true;
    }
    const next = this.snapshot.findings.find((finding) => FIXABLE.has(finding.kind) && !this.triedNow(finding));
    if (!next) return false;
    this.tryFix(next);
    // Told when the last was tried: buttons that come one after another are restless.
    if (!this.snapshot.findings.some((finding) => FIXABLE.has(finding.kind) && !this.triedNow(finding))) this.make();
    return true;
  }

  private slideOf(finding: Finding): Slide | undefined {
    return this.session.deck.slides.find((slide) => slide.id === finding.slide);
  }

  private triedNow(finding: Finding): { operations: Operations | null } | undefined {
    const tried = this.tried.get(finding.key);
    return tried && tried.slide === this.slideOf(finding) && tried.theme === this.session.deck.theme ? tried : undefined;
  }

  private tryFix(finding: Finding): Operations | null {
    const known = this.triedNow(finding);
    if (known) return known.operations;
    const slide = this.slideOf(finding);
    if (!slide) return null;
    const { deck } = this.session;
    const operations = fixFor(deck, finding);
    this.tried.set(finding.key, { slide, theme: deck.theme, operations });
    return operations;
  }

  /** Makes the list from what is known now, and tells the views. */
  private make(): void {
    const { deck } = this.session;
    const facts = { pictures: this.pictures, pages: this.pages, web: this.web };
    const all: Finding[] = [];
    const addresses = new Set<string>();
    for (const slide of [...deck.slides, null]) {
      if (slide?.hidden) continue;
      const scanned = this.scans.get(slide ?? deck.theme);
      if (!scanned) continue;
      if (slide) for (const use of scanned.web) addresses.add(use.address);
      all.push(...findingsOf(deck, slide, slide ? this.lint.issuesOf(slide.id) : [], scanned, facts));
    }
    const keys = new Set(all.map((finding) => finding.key));
    for (const key of this.tried.keys()) if (!keys.has(key)) this.tried.delete(key);
    for (const [key, slide] of this.done) if (!keys.has(key) || !deck.slides.includes(slide)) this.done.delete(key);
    const findings = all.filter((finding) => !this.left.has(finding.key) && !this.done.has(finding.key));
    const lint = this.lint.getSnapshot();
    this.publish({
      findings,
      fixable: new Set(findings.filter((finding) => this.triedNow(finding)?.operations).map((finding) => finding.key)),
      looked: this.snapshot.looked || lint.settled,
      estimated: lint.estimated,
      time: talkTime(deck.slides, this.runs),
      left: all.filter((finding) => this.left.has(finding.key)).length,
      web: { waiting: [...addresses].filter((address) => !this.web.has(address)).length, looking: this.looking },
    });
  }

  private publish(next: BeforeSnapshot): void {
    const said = (snapshot: BeforeSnapshot): string => JSON.stringify({ ...snapshot, fixable: [...snapshot.fixable] });
    if (said(next) === said(this.snapshot)) return;
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }

  /** Asks about the pictures nobody looked at yet, a few at a time. A picture on the web is left alone: that is asked for. */
  private askPictures(): void {
    const { deck } = this.session;
    for (const part of [deck.theme, ...deck.slides.filter((slide) => !slide.hidden)]) {
      for (const { path } of this.scans.get(part)?.pictures ?? []) {
        if (this.asking.size >= AT_ONCE) return;
        if (this.pictures.has(path) || this.asking.has(path) || isRemote(path)) continue;
        this.asking.add(path);
        void this.look(path, this.doubted.delete(path))
          // The host could not say: nothing is held against the picture.
          .catch((): PictureFact => ({ there: true }))
          .then((fact) => {
            this.asking.delete(path);
            this.pictures.set(path, fact);
            this.renew(0);
          });
      }
    }
  }

  // ---- what the person does

  /** Looks at the web addresses, because the person asked. */
  async lookAtWeb(): Promise<void> {
    if (this.looking) return;
    this.looking = true;
    this.make();
    const waiting = [...new Set(this.session.deck.slides.filter((slide) => !slide.hidden).flatMap((slide) => (this.scans.get(slide)?.web ?? []).map((use) => use.address)))];
    for (let at = 0; at < waiting.length; at += AT_ONCE) {
      await Promise.all(waiting.slice(at, at + AT_ONCE).map(async (address) => this.web.set(address, await this.reach(address).catch(() => false))));
    }
    this.looking = false;
    if (!this.session.ended) this.make();
  }

  /** Puts these findings right as one step of undo. Answers how many were. */
  fix(findings: readonly Finding[]): number {
    // Words typed a moment ago are part of the slide that is changed, and an open box would write over the change.
    this.session.commitOpen();
    this.session.stopEditing();
    const plans = findings.flatMap((finding) => {
      const operations = this.tryFix(finding);
      return operations ? [{ finding, operations }] : [];
    });
    if (plans.length === 0 || this.session.run(() => this.session.core.applyBatch(plans.flatMap((plan) => plan.operations))) === undefined) return 0;
    for (const { finding } of plans) {
      const slide = this.slideOf(finding);
      if (slide) this.done.set(finding.key, slide);
    }
    this.make();
    return plans.length;
  }

  /** Lists these findings no more, for this deck in this browser. */
  leave(findings: readonly Finding[]): void {
    this.keep(new Set([...this.left, ...findings.map((finding) => finding.key)]));
  }

  /** Lists again what was left. */
  showLeft(): void {
    this.keep(new Set());
  }

  private keep(left: ReadonlySet<string>): void {
    this.left = left;
    writeLeft(this.session.deck.id, left);
    this.make();
    this.goOn();
  }

  /** Reads the rehearsals again: the person came back from one, perhaps. */
  refresh(): void {
    if (this.holders > 0) this.askRuns(this.session.deck.id);
  }

  dispose(): void {
    this.holders = 0;
    this.stop();
    this.listeners.clear();
  }
}

const lists = new WeakMap<EditorSession, BeforeList>();

/** The list of an editing session, made the first time it is asked for. It ends with the session. */
export function beforeOf(session: EditorSession): BeforeList {
  let list = lists.get(session);
  if (!list) {
    const made = new BeforeList(session);
    list = made;
    lists.set(session, made);
    session.onDispose(() => {
      made.dispose();
      lists.delete(session);
    });
  }
  return list;
}
