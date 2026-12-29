// The popup once paired: what to send (the selection, the page or only its
// link), where it goes (Captures, a project or a page), a note, tags, and Send.
// Kasten is asked for the places when it opens, so a Kasten that is closed is said at
// once; what is sent then waits in the browser.

import { NO_AREA } from "./background.js";
import { build, buildPaper, isPaper, MAX_NOTE, parseTags, readInTime, type Built, type What } from "./capture.js";
import { Kasten } from "./client.js";
import { sendClip, waitsText, type Outcome } from "./deliver.js";
import { fill, h } from "./dom.js";
import type { PageRead } from "./env.js";
import type { Settings, Target, Targets } from "./model.js";
import { isPdf, isWebPage } from "./page.js";
import { findPages, pageFinder } from "./popup-find.js";
import { noticeLine, trouble, type Notice, type PopupEnv } from "./popup-env.js";
import { forgetPairing, saveLastTarget } from "./settings.js";
import { dropClip, FULL, keepClip, makeClip, takeResult, type Clip } from "./waiting.js";

const encode = (target: Target): string => (target.kind === "inbox" ? "inbox" : target.kind === "project" ? `project:${target.project}` : `page:${target.path}`);

const decode = (value: string): Target => {
  if (value.startsWith("project:")) return { kind: "project", project: value.slice(8) };
  if (value.startsWith("page:")) return { kind: "page", path: value.slice(5) };
  return { kind: "inbox" };
};

/** "Another page…" in the list of places: no place yet, the page is still to be found. */
const FIND = "find";

const kb = (n: number): string => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const WORDS: Record<Built["kept"], string> = { selection: "The selection", page: "The page", text: "The page's text", link: "Only the link", picture: "The picture", pdf: "KastenFlow fetches the PDF into its sources" };

/** The places to offer while Kasten is not there to name them: the inbox, and where the last capture went. */
const knownPlaces = ({ vault, lastTarget: last }: Settings): Targets => ({
  vault: vault ?? "",
  inbox: { name: "Captures" },
  projects: last.kind === "project" ? [{ id: last.project, name: last.project }] : [],
  pages: last.kind === "page" ? [{ path: last.path, title: last.path }] : [],
});

/** The places with the page the last capture went to, when it is not one of those changed last. */
async function withLast(kasten: Kasten, { lastTarget: last }: Settings, places: Targets): Promise<Targets> {
  if (last.kind !== "page" || places.pages.some(({ path }) => path === last.path)) return places;
  const found = await findPages((page) => kasten.targets(page), last.path).catch(() => []);
  return { ...places, pages: [...found.filter(({ path }) => path === last.path), ...places.pages] };
}

/** What the form is about. */
interface Page {
  tabId: number | undefined;
  url: string;
  title: string;
  /** Whether it is a web page, which can be sent. */
  web: boolean;
  read: PageRead | null;
}

/** The popup of a paired browser. `mine` takes the clips made here; `again` shows the popup afresh, with a line above it. */
export async function captureView(env: PopupEnv, root: HTMLElement, settings: Settings, notice: Notice | null, mine: Set<string>, again: (notice: Notice | null) => Promise<void>): Promise<void> {
  fill(root, h("p", { role: "status" }, "Reading the page…"));
  const kasten = new Kasten(settings.port, settings.token, env.send);
  const tab = await env.activeTab().catch(() => undefined);
  const web = isWebPage(tab?.url);
  const [places, page] = await Promise.allSettled([kasten.targets(), web && tab?.id !== undefined ? readInTime(env.read, tab.id) : Promise.resolve(null)]);
  const read: PageRead | null = page.status === "fulfilled" ? page.value : null;
  const about: Page = { tabId: tab?.id, url: tab?.url ?? "", title: tab?.title ?? read?.title ?? "", web, read };
  if (places.status === "fulfilled") return form(env, root, settings, about, await withLast(kasten, settings, places.value), true, notice, mine, again);
  const said = await trouble(env, places.reason);
  // An unpaired browser is asked to pair again. Without Kasten a clip is still made, and waits for it.
  if (said.unpaired) return again({ text: said.text, bad: true });
  form(env, root, settings, about, knownPlaces(settings), false, { text: `${said.text} What you keep now waits in this browser until then.`, bad: true }, mine, again);
}

/** `there`: Kasten answered. */
function form(env: PopupEnv, root: HTMLElement, settings: Settings, { tabId, url, title, web, read }: Page, places: Targets, there: boolean, notice: Notice | null, mine: Set<string>, again: (notice: Notice | null) => Promise<void>): void {
  const hasSelection = Boolean(read?.selectionText.trim());
  const pdf = isPdf(url, read);
  const first: What = pdf ? "pdf" : hasSelection ? "selection" : read ? "page" : "link";
  const titleField = h("input", { id: "title", name: "title", value: title, maxlength: 300 });
  const radio = (what: What, label: string, on: boolean) => h("label", { class: "choice" }, h("input", { type: "radio", name: "what", value: what, checked: what === first, disabled: !on, onchange: () => summarise() }), label);
  const words = hasSelection ? read!.selectionText.trim().split(/\s+/).length : 0;
  const choices = h(
    "fieldset",
    {},
    h("legend", {}, "What to send"),
    ...(pdf
      ? [radio("pdf", "The PDF, into your sources", true)]
      : [
          radio("selection", hasSelection ? `The selection (${words} ${words === 1 ? "word" : "words"})` : "The selection (none)", hasSelection),
          radio("page", "The page", read !== null),
        ]),
    radio("link", "Only the link", web),
  );
  const chosenTarget = encode(settings.lastTarget);
  const known = new Set([...places.projects.map((p) => `project:${p.id}`), ...places.pages.map((p) => `page:${p.path}`)]);
  const option = (value: string, label: string) => h("option", { value, selected: value === chosenTarget && (value === "inbox" || known.has(value)) }, label);
  const where = h(
    "select",
    { id: "where", name: "where" },
    option("inbox", `${places.inbox.name} (a note in your Inbox)`),
    places.projects.length > 0 ? h("optgroup", { label: "A note in a project" }, ...places.projects.map((p) => option(`project:${p.id}`, p.name))) : null,
    places.pages.length > 0 ? h("optgroup", { label: "A quote in a page" }, ...places.pages.map((p) => option(`page:${p.path}`, p.title || p.path)), there ? option(FIND, "Another page…") : null) : null,
  );
  const finder = pageFinder(
    (page) => new Kasten(settings.port, settings.token, env.send).targets(page),
    (page) => {
      const value = `page:${page.path}`;
      if (![...where.options].some((o) => o.value === value)) where.querySelector(`option[value=${FIND}]`)?.before(option(value, page.title || page.path));
      where.value = value;
      placed();
      where.focus();
    },
  );
  finder.element.hidden = true;
  const placed = () => {
    finder.element.hidden = where.value !== FIND;
    if (!finder.element.hidden) finder.field.focus();
    summarise();
  };
  const tags = h("input", { id: "tags", name: "tags", placeholder: "reading, rust", autocomplete: "off", spellcheck: "false" });
  const note = h("textarea", { id: "note", name: "note", rows: 2, placeholder: "Why you keep it, or a to-do" });
  const summary = h("p", { class: "hint", "aria-live": "polite" });
  const result = h("p", { role: "status", class: "notice", hidden: true });
  const send = h("button", { type: "submit", class: "primary", disabled: !web });
  /** A PDF has no place to pick, no note and no tags. */
  const forCards = h("div", { class: "fields" }, h("label", { for: "where" }, "Send to"), where, finder.element, h("label", { for: "note" }, "Note"), note, h("label", { for: "tags" }, "Tags"), tags);

  const what = (): What => (root.querySelector<HTMLInputElement>("input[name=what]:checked")?.value as What | undefined) ?? first;
  const built = (): Built | string => {
    const parsed = parseTags(tags.value);
    if (parsed.bad.length > 0) return `These cannot be tags: ${parsed.bad.join(", ")}. Use letters, digits, dashes and slashes.`;
    // Said instead of cut: these are the person's own words.
    const over = note.value.trim().length - MAX_NOTE;
    if (over > 0) return `The note is ${over} ${over === 1 ? "character" : "characters"} too long. Up to ${MAX_NOTE} fit.`;
    if (what() !== "pdf" && where.value === FIND) return "Find the page it goes to, or pick another place.";
    return build({ url, title: titleField.value, read, what: what(), target: decode(where.value), tags: parsed.tags, note: note.value });
  };
  function summarise(): void {
    const made = built();
    const unread = read ? "" : "The page's text could not be read, so only its link can go. ";
    const how = typeof made === "string" ? "" : made.cut ? ", cut to fit" : made.plain && made.kept === "selection" ? ", as plain text" : "";
    const fetched = what() === "pdf";
    forCards.hidden = fetched;
    send.textContent = fetched ? "Keep this PDF" : there ? "Send to KastenFlow" : "Keep for KastenFlow";
    summary.textContent = !web ? "Only web pages can be sent." : typeof made === "string" ? made : fetched ? `${WORDS.pdf}.` : `${unread}${WORDS[made.kept]}${how} · ${kb(JSON.stringify(made.request).length)}`;
  }
  const say = (text: string, bad: boolean) => {
    result.textContent = text;
    result.className = bad ? "notice is-bad" : "notice";
    result.setAttribute("role", bad ? "alert" : "status");
    result.hidden = false;
  };
  /** Nothing more to do here. */
  const finish = () => {
    send.hidden = true;
    paper.hidden = true;
    area.hidden = true;
    done.hidden = false;
    done.focus();
  };
  /** Keeps the clip in the browser, then has it sent: a popup that is closed meanwhile loses nothing. */
  const sendKept = async (clip: Clip): Promise<Outcome> => {
    mine.add(clip.id);
    if (!(await keepClip(env.storage, clip))) {
      const outcome = await sendClip(env, clip);
      return outcome.kind === "waits" && !outcome.unpaired ? { kind: "refused", text: FULL } : outcome;
    }
    const went = (await env.sendWaiting().catch((): Record<string, Outcome> => ({})))[clip.id];
    // How it went is said here, not again when the popup opens next.
    const told = await takeResult(env.storage, clip.id);
    const outcome: Outcome = went ?? (told !== null ? { kind: "sent", text: told } : { kind: "waits", text: "It could not be sent now" });
    // What was not sent is still in the form, so it does not wait as well.
    if (outcome.kind === "saved" || outcome.kind === "refused") await dropClip(env.storage, clip.id);
    return outcome;
  };
  /** `snapshot` keeps the page although Kasten said it is saved: a second note that points back at the first. */
  const submit = async (snapshot = false) => {
    const made = built();
    if (typeof made === "string") return say(made, true);
    send.disabled = true;
    another.hidden = true;
    say(made.kept === "pdf" ? "Fetching the PDF…" : "Sending…", false);
    const clip = makeClip(snapshot ? { ...made, request: { ...made.request, again: true } } : made);
    const outcome = await sendKept(clip);
    if (outcome.kind === "sent" || outcome.kind === "waits") {
      if (made.kept !== "pdf") await saveLastTarget(env.storage, made.request.target ?? { kind: "inbox" }).catch(() => {});
      if (outcome.unpaired) return again({ text: waitsText(clip, outcome), bad: true });
      // A Kasten that is not there was told above the form.
      say(outcome.kind === "sent" ? outcome.text : waitsText(clip, outcome, !there), false);
      return finish();
    }
    send.disabled = !web;
    if (outcome.kind === "refused") return say(outcome.text, true);
    // Told, not saved: a second note is made only when asked for.
    say(`${outcome.text}. Nothing was sent.`, false);
    another.hidden = false;
    another.focus();
  };
  /** "Save as paper": the page's own tags go to KastenFlow, which shows a form to check; nothing is kept until it is added there. */
  const submitPaper = async () => {
    if (!read?.paper) return;
    if (note.value.trim()) return say("A paper goes without a note. Send the page to keep your note, or empty the field first.", true);
    paper.disabled = true;
    say("Sending…", false);
    try {
      const saved = await new Kasten(settings.port, settings.token, env.send).capture(buildPaper({ url, title: titleField.value, tags: read.paper }));
      say(`Sent to ${saved.place}. Open KastenFlow to check the details and add the paper; nothing is saved until you do.`, false);
      finish();
    } catch (error) {
      const said = await trouble(env, error);
      if (said.unpaired) return again({ text: said.text, bad: true });
      paper.disabled = false;
      say(said.text, true);
    }
  };
  const paper = h("button", { type: "button", hidden: !there || !web || !read?.paper || !isPaper(read.paper), title: "Send the page's own citation tags to KastenFlow, to check and add as a reference", onclick: () => void submitPaper() }, "Save as paper");
  /** The box is drawn in the page, so the popup makes way for it. */
  const drawArea = async () => {
    if (tabId !== undefined && (await env.pickArea(tabId))) return env.close();
    say(NO_AREA, true);
  };
  const area = h("button", { type: "button", hidden: !web || tabId === undefined || pdf, title: "Draw a box in the page: a picture of it goes to where your last capture went", onclick: () => void drawArea() }, "Picture of an area");
  const another = h("button", { type: "button", hidden: true, onclick: () => void submit(true) }, "Save another snapshot");
  /** Shows the form afresh, with the note that was typed unless it is kept already. */
  const tryAgain = async () => {
    const typed = done.hidden ? note.value : "";
    await again(null);
    const next = document.querySelector<HTMLTextAreaElement>("textarea#note");
    if (!next || !typed) return;
    next.value = typed;
    next.dispatchEvent(new Event("input"));
  };
  const retry = h("button", { type: "button", hidden: there, onclick: () => void tryAgain() }, "Try again");
  const done = h("button", { type: "button", class: "primary", hidden: true, onclick: () => env.close() }, "Done");
  const unpair = h("button", { type: "button", class: "quiet", onclick: () => void forgetPairing(env.storage).then(() => again({ text: "Unpaired here. Revoke it in KastenFlow's Settings, under Browser, too.", bad: false })) }, "Unpair this browser");

  fill(
    root,
    noticeLine(notice),
    h(
      "form",
      {
        onsubmit: (event) => {
          event.preventDefault();
          void submit();
        },
      },
      h("label", { for: "title" }, "Title"),
      titleField,
      choices,
      forCards,
      summary,
      result,
      h("div", { class: "actions" }, send, area, paper, another, retry, done),
    ),
    h("p", { class: "hint" }, `${there ? "Connected to" : "Paired with"} ${places.vault || "KastenFlow"}. `, unpair),
  );
  for (const field of [titleField, note, tags]) field.addEventListener("input", summarise);
  where.addEventListener("change", placed);
  summarise();
  send.focus();
}
