// Moving between screens. The browser's own history is the only memory of
// where a person has been, so its Back button, the back gesture and the
// arrow on a screen all do the same.

import { fromHash, isTab, toHash, type Route, type Tab } from "./routes";

export interface Place {
  /** The same for the same screen, so that it keeps its scroll and its state. */
  key: string;
  route: Route;
}

export interface Trail {
  /** The screens up to the present one, from the oldest still known. */
  places: Place[];
  /** Which way the last step went. */
  way: "forward" | "back" | "across" | "none";
  /** The browser has already shown the step itself, as after a swipe. */
  shown: boolean;
}

interface History {
  readonly state: unknown;
  pushState(state: unknown, title: string, url: string): void;
  replaceState(state: unknown, title: string, url: string): void;
  go(by: number): void;
}

interface Browser {
  history: History;
  location: { hash: string };
  addEventListener(type: "popstate", heard: (event: { state: unknown; hasUAVisualTransition?: boolean }) => void): void;
}

const START: Tab = "capture";
const placeIn = (state: unknown): number => (typeof state === "object" && state !== null && typeof (state as { at?: unknown }).at === "number" ? (state as { at: number }).at : -1);

export class Nav {
  private readonly known = new Map<number, Route>();
  private at: number;
  private trail: Trail | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly browser: Browser) {
    this.at = Math.max(0, placeIn(browser.history.state));
    this.known.set(this.at, fromHash(browser.location.hash));
    browser.history.replaceState({ at: this.at }, "", toHash(this.route));
    this.trail = this.look("none", false);
    browser.addEventListener("popstate", (event) => {
      let to = placeIn(event.state);
      // An address typed or tapped by hand has no place yet: it comes after this one.
      if (to < 0) browser.history.replaceState({ at: (to = this.at + 1) }, "", browser.location.hash || toHash({ at: START }));
      const way = to < this.at ? "back" : "forward";
      this.at = to;
      this.known.set(to, fromHash(browser.location.hash));
      this.tell(way, event.hasUAVisualTransition === true);
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly get = (): Trail => this.trail!;

  get route(): Route {
    return this.known.get(this.at)!;
  }

  go(route: Route): void {
    if (toHash(route) === toHash(this.route)) return;
    for (const at of this.known.keys()) if (at > this.at) this.known.delete(at);
    this.at++;
    this.known.set(this.at, route);
    this.browser.history.pushState({ at: this.at }, "", toHash(route));
    this.tell("forward", false);
  }

  /** One step back; on a screen that was opened directly, to where it belongs. */
  back(): void {
    if (this.at > 0) this.browser.history.go(-1);
    else this.replace({ at: this.route.at === "day" ? "journal" : "notes" }, "back");
  }

  /**
   * To a tab. Back from any tab leads to Capture and then out, so tapping
   * round does not pile up steps; a tap on the tab one is in goes to its start.
   */
  tab(tab: Tab): void {
    const root = this.rootAt();
    const current = this.known.get(root);
    if (current?.at === tab) {
      if (this.at > root) this.browser.history.go(root - this.at);
      return;
    }
    if (!isTab(this.route)) return this.go({ at: tab });
    const before = this.known.get(this.at - 1);
    if (before?.at === tab) this.browser.history.go(-1);
    else if (this.at === 0 || this.route.at === START) this.go({ at: tab });
    else this.replace({ at: tab }, "across");
  }

  private replace(route: Route, way: Trail["way"]): void {
    this.known.set(this.at, route);
    this.browser.history.replaceState({ at: this.at }, "", toHash(route));
    this.tell(way, false);
  }

  /** Where the present tab began. */
  private rootAt(): number {
    let at = this.at;
    while (this.known.has(at - 1) && !isTab(this.known.get(at)!)) at--;
    return at;
  }

  private tell(way: Trail["way"], shown: boolean): void {
    this.trail = this.look(way, shown);
    this.listeners.forEach((listener) => listener());
  }

  private look(way: Trail["way"], shown: boolean): Trail {
    const places: Place[] = [];
    for (let at = this.at; this.known.has(at); at--) {
      const route = this.known.get(at)!;
      places.unshift({ key: isTab(route) ? route.at : `${at} ${toHash(route)}`, route });
    }
    const last = places[places.length - 1]!;
    const before = this.trail?.places.at(-1);
    return { places, way: before && isTab(last.route) && isTab(before.route) ? "across" : way, shown };
  }
}
