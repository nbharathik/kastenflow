// Where the page starts.

import { createRoot } from "react-dom/client";

import { sharedText } from "../capture/file";
import type { Store } from "../store/store";
import { App } from "./App";
import { Nav } from "./nav";
import { Prefs } from "./prefs";
import type { Session } from "./session";
import { keepPage } from "./update";
import { makeSession } from "./world";
import "./styles/base.css";
import "./styles/frame.css";
import "./styles/screens.css";
import "./styles/page.css";
import "./styles/blocks.css";
import "./styles/wide.css";

/** Between looks for what is new while the page is open and seen. */
const OFTEN = 5 * 60_000;

async function start(): Promise<void> {
  fitScreen();
  const { session, own, shared, started } = await makeSession();
  const prefs = new Prefs(own, (size) => document.documentElement.style.setProperty("font-size", `${size * 100}%`));
  await prefs.start();
  const nav = new Nav(window as never);
  history.scrollRestoration = "manual";
  await takeShared(shared, prefs, nav);
  createRoot(document.getElementById("root")!).render(<App session={session} nav={nav} prefs={prefs} />);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void prefs.flush());
  addEventListener("pagehide", () => void prefs.flush());
  await started.catch(() => undefined);
  stayFresh(session);
  if (session.get().status === "in" && !session.get().sample) void navigator.storage?.persist?.().catch(() => false);
  if (import.meta.env.PROD) await keepPage().catch(() => undefined);
}

/** What another app shared is put into the capture box, after anything already there. */
async function takeShared(store: Store, prefs: Prefs, nav: Nav): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (!params.has("shared")) return;
  history.replaceState(history.state, "", `${location.pathname}#/capture`);
  const shared = await store.get<{ title?: string; text?: string; url?: string }>("shared", "last").catch(() => undefined);
  await store.write([{ table: "shared", key: "last", value: undefined }]).catch(() => undefined);
  const text = shared ? sharedText(shared) : "";
  if (!text) return;
  const draft = prefs.getDraft();
  prefs.setDraft({ ...draft, text: draft.text.trim() ? `${draft.text.trimEnd()}\n\n${text}` : text });
  void prefs.flush();
  nav.tab("capture");
}

/** Looks for what is new when the page comes to the front, when the connection comes back, and now and then. */
function stayFresh(session: Session): void {
  let last = 0;
  const look = (least: number) => {
    if (document.visibilityState !== "visible" || Date.now() - last < least) return;
    last = Date.now();
    void session.refresh(false);
  };
  look(0);
  document.addEventListener("visibilitychange", () => look(20_000));
  addEventListener("online", () => look(0));
  setInterval(() => look(OFTEN), 60_000);
}

/** The app is as high as what the keyboard leaves free, on phones where the keyboard covers the page instead of shrinking it. */
function fitScreen(): void {
  const view = window.visualViewport;
  const root = document.documentElement;
  if (!view) return;
  let full = 0;
  const fit = () => {
    // Zoomed in with two fingers, the page keeps its size.
    if (view.scale > 1.01) return;
    if (Math.abs(root.clientWidth - view.width) < 2) full = Math.max(full, view.height);
    root.style.setProperty("--height", `${view.height}px`);
    root.style.setProperty("--top", `${view.offsetTop}px`);
    const typing = document.activeElement?.matches("input, textarea") ?? false;
    root.toggleAttribute("data-keyboard", typing && full - view.height > 140);
  };
  let width = view.width;
  view.addEventListener("resize", () => {
    if (view.width !== width) full = 0;
    width = view.width;
    fit();
  });
  view.addEventListener("scroll", fit);
  addEventListener("focusin", fit);
  addEventListener("focusout", fit);
  fit();
}

// A page of somebody else that shows this one in a frame could trick a tap or a paste out of a person.
if (window.top !== window.self) document.getElementById("root")!.textContent = "Open this page by itself to see your notes.";
else void start();
