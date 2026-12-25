// The extension's popup, in a page of its own: pairing with the code Kasten's
// Settings shows, then sending the selection, the page or the link, where the
// person picks, with tags; and every way Kasten may not be there.

import { fireEvent, waitFor, within } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendNow } from "../../../../../browser-extension/src/background";
import { MAX_NOTE } from "../../../../../browser-extension/src/capture";
import type { PageRead, Tab } from "../../../../../browser-extension/src/env";
import { startPopup, type PopupEnv } from "../../../../../browser-extension/src/popup";
import { FULL, type Clip } from "../../../../../browser-extension/src/waiting";
import { PLACES, READ, TAB, browser, kasten, kept, memory, type Answer, type Call } from "./kit";

const TOKEN = "tok-43-characters-long-0123456789abcdefghi";
let root: HTMLElement;

beforeEach(() => {
  root = document.createElement("main");
  document.body.append(root);
});

afterEach(() => {
  root.remove();
});

function open(stored: Record<string, unknown> = { token: TOKEN, vault: "Notes" }, answer?: (call: Call) => Answer | undefined, options: { tab?: Tab; page?: PageRead | null; area?: boolean } = {}) {
  const storage = memory(stored);
  const fake = kasten(answer);
  const close = vi.fn();
  const clearBadge = vi.fn();
  const pickArea = vi.fn(() => Promise.resolve(options.area ?? true));
  const env: PopupEnv = {
    storage,
    activeTab: () => Promise.resolve("tab" in options ? options.tab : TAB),
    read: () => Promise.resolve("page" in options ? (options.page ?? null) : READ),
    pickArea,
    send: fake.send,
    sendWaiting: () => sendNow(browser(storage, fake.send).env),
    clearBadge,
    close,
    browser: "Edge",
  };
  const started = startPopup(env, root);
  return { storage, fake, close, clearBadge, pickArea, started };
}

const within_ = () => within(root);
const text = (label: string) => (within_().getByLabelText(label) as HTMLInputElement | HTMLSelectElement).value;
const type = (label: string, value: string) => fireEvent.input(within_().getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(within_().getByRole("button", { name }));
const captured = ({ calls }: { calls: Call[] }) => calls.find((c) => c.path === "/v1/capture")!.body;
const send = async () => {
  fireEvent.submit(root.querySelector("form")!);
  await waitFor(() => expect(within_().getByRole("button", { name: "Done" }).hidden).toBe(false));
};

describe("a browser that is not paired", () => {
  it("asks for the code, and says how to get one", async () => {
    const { started, clearBadge } = open({});
    await started;
    expect(clearBadge).toHaveBeenCalled();
    expect(within_().getByRole("heading", { name: "Send to KastenFlow" })).toBeTruthy();
    expect(within_().getByText(/Settings → Browser/)).toBeTruthy();
    expect(within_().getByLabelText("Pairing code")).toBe(document.activeElement);
    expect(text("Port KastenFlow listens on")).toBe("7434");
  });

  it("pairs with the right code, keeps the token, and goes on to the capture form", async () => {
    const { started, fake, storage } = open({});
    await started;
    type("Pairing code", "ABCD-2345");
    fireEvent.submit(root.querySelector("form")!);
    await waitFor(() => expect(within_().getByRole("button", { name: "Send to KastenFlow" })).toBeTruthy());
    expect(fake.calls[0]).toMatchObject({ path: "/v1/pair", body: { code: "ABCD-2345", label: "Edge" } });
    expect(storage.data["token"]).toBe(TOKEN);
    expect(storage.data["vault"]).toBe("Notes");
    expect(within_().getByRole("status").textContent).toContain("Paired with Notes");
  });

  it("says what Kasten said about a wrong code, and can try again", async () => {
    const { started, storage } = open({}, (call) => (call.path === "/v1/pair" ? { status: 403, body: { error: "That code is not right. 4 tries are left" } } : undefined));
    await started;
    type("Pairing code", "WRONGONE");
    fireEvent.submit(root.querySelector("form")!);
    expect((await within_().findByRole("alert")).textContent).toBe("That code is not right. 4 tries are left");
    expect(storage.data["token"]).toBeUndefined();
    expect((within_().getByRole("button", { name: "Pair" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says Kasten is not there when it is closed, and sends to the port that was typed", async () => {
    const { started, fake, storage } = open({}, () => "closed");
    await started;
    type("Port KastenFlow listens on", "7500");
    type("Pairing code", "ABCD2345");
    fireEvent.submit(root.querySelector("form")!);
    expect((await within_().findByRole("alert")).textContent).toContain("127.0.0.1:7500");
    expect(fake.calls[0]!.url).toBe("http://127.0.0.1:7500/v1/pair");
    expect(storage.data["port"]).toBe(7500);
  });

  it("refuses a port that is not one", async () => {
    const { started, fake } = open({});
    await started;
    for (const port of ["80", "70000", "abc", ""]) {
      type("Port KastenFlow listens on", port);
      fireEvent.submit(root.querySelector("form")!);
      expect((await within_().findByRole("alert")).textContent).toBe("A port is a number from 1024 to 65535.");
    }
    expect(fake.calls).toEqual([]);
  });
});

describe("a paired browser", () => {
  it("offers the selection first, with the page's title, and the places Kasten lists", async () => {
    const { started, fake } = open();
    await started;
    expect(fake.calls.map((c) => c.path)).toEqual(["/v1/targets"]);
    expect(text("Title")).toBe("Slip-box basics");
    const selection = within_().getByRole("radio", { name: /The selection \(4 words\)/ }) as HTMLInputElement;
    expect(selection.checked).toBe(true);
    expect((within_().getByRole("radio", { name: "The page" }) as HTMLInputElement).checked).toBe(false);
    const where = within_().getByLabelText("Send to") as HTMLSelectElement;
    expect([...where.options].map((o) => [o.value, o.textContent])).toEqual([
      ["inbox", "Captures (a note in your Inbox)"],
      ["project:trip", "Trip"],
      ["project:work", "Work"],
      ["page:library/reading.md", "Reading list"],
      ["find", "Another page…"],
    ]);
    expect(where.value).toBe("inbox");
    expect(within_().getByText(/Connected to Notes/)).toBeTruthy();
    expect(within_().getByText(/The selection · /)).toBeTruthy();
  });

  it("finds a page that was changed long ago, and offers it again the next time", async () => {
    const garden = { path: "library/garden.md", title: "Garden" };
    const answer = ({ url }: Call) => (/targets\?page=(gar|library%2Fgarden\.md)$/.test(url) ? { body: { ...PLACES, pages: [garden] } } : undefined);
    const { started, fake, storage } = open(undefined, answer);
    await started;
    const where = () => within_().getByLabelText("Send to") as HTMLSelectElement;
    fireEvent.change(where(), { target: { value: "find" } });
    expect(document.activeElement).toBe(within_().getByLabelText("Find a page"));
    // Nothing goes while no page is chosen.
    fireEvent.submit(root.querySelector("form")!);
    expect(within_().getByRole("alert").textContent).toBe("Find the page it goes to, or pick another place.");
    type("Find a page", "gar");
    await within_().findByRole("button", { name: "Garden" });
    fireEvent.keyDown(within_().getByLabelText("Find a page"), { key: "Enter" });
    expect(where().value).toBe("page:library/garden.md");
    await send();
    expect(captured(fake)).toMatchObject({ target: { kind: "page", path: "library/garden.md" } });
    root.replaceChildren();
    const next = open({ ...storage.data }, answer);
    await next.started;
    expect(where().value).toBe("page:library/garden.md");
    expect(where().selectedOptions[0]!.textContent).toBe("Garden");
  });

  it("sends the selection to the inbox, then says so and offers Done", async () => {
    const { started, fake, storage, close } = open();
    await started;
    await send();
    const sent = fake.calls.find((c) => c.path === "/v1/capture")!;
    expect(sent.body).toEqual({ url: TAB.url, title: "Slip-box basics", html: "<p>One idea per note.</p>", target: { kind: "inbox" } });
    expect(within_().getByText(/Sent to Captures: Slip-box basics/)).toBeTruthy();
    expect(root.querySelector<HTMLButtonElement>("button[type=submit]")!.hidden).toBe(true);
    expect(storage.data["lastTarget"]).toEqual({ kind: "inbox" });
    press("Done");
    expect(close).toHaveBeenCalled();
  });

  it("sends the page to a project, with tags and the title as edited, and remembers the place", async () => {
    const { started, fake, storage } = open();
    await started;
    fireEvent.click(within_().getByRole("radio", { name: "The page" }));
    type("Title", "My own title");
    fireEvent.change(within_().getByLabelText("Send to"), { target: { value: "project:trip" } });
    type("Tags", "reading, #rust later");
    await send();
    expect(fake.calls.find((c) => c.path === "/v1/capture")!.body).toEqual({ url: TAB.url, title: "My own title", html: READ.html, target: { kind: "project", project: "trip" }, tags: ["reading", "rust", "later"] });
    expect(storage.data["lastTarget"]).toEqual({ kind: "project", project: "trip" });
    expect(within_().getByText(/Sent to trip/)).toBeTruthy();
  });

  it("sends a note typed in the popup beside the page, with when it was written", async () => {
    const { started, fake } = open();
    await started;
    expect(within_().getByPlaceholderText("Why you keep it, or a to-do")).toBe(within_().getByLabelText("Note"));
    type("Note", "  read again tomorrow #work\n");
    await send();
    expect(captured(fake)).toEqual({ url: TAB.url, title: "Slip-box basics", html: READ.selectionHtml, target: { kind: "inbox" }, note: "read again tomorrow #work", noted: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/) });
  });

  it("says that a note is too long and keeps every word of it in the field", async () => {
    const { started, fake } = open();
    await started;
    const long = "x".repeat(MAX_NOTE + 2);
    type("Note", long);
    fireEvent.submit(root.querySelector("form")!);
    expect((await within_().findByRole("alert")).textContent).toBe("The note is 2 characters too long. Up to 2000 fit.");
    expect(text("Note")).toBe(long);
    expect(fake.calls.map((c) => c.path)).toEqual(["/v1/targets"]);
  });

  it("lets a clip with a note wait for a KastenFlow that knows notes", async () => {
    const old = { status: 400, body: { error: "That request is not what KastenFlow expects: unknown field `note`, expected one of `url`, `title`" } };
    const { started, fake, storage } = open(undefined, (call) => (call.path === "/v1/capture" ? old : undefined));
    await started;
    type("Note", "Why I keep it");
    await send();
    expect(within_().getByText(/too old to take a note\. Update it.*waits in this browser/)).toBeTruthy();
    // Not tried in the Inbox as well, and nothing of it is dropped.
    expect(fake.calls.filter((c) => c.path === "/v1/capture")).toHaveLength(1);
    expect(kept<Clip>(storage, "clip:")).toMatchObject([{ request: { note: "Why I keep it", html: READ.selectionHtml } }]);
    expect(kept<Clip>(storage, "clip:")[0]!.held).toBeUndefined();
  });

  it("keeps the note that was typed when it tries again", async () => {
    let closed = true;
    const { started } = open(undefined, () => (closed ? "closed" : undefined));
    await started;
    type("Note", "Why I keep it");
    closed = false;
    press("Try again");
    await within_().findByRole("button", { name: "Send to KastenFlow" });
    await waitFor(() => expect(text("Note")).toBe("Why I keep it"));
  });

  it("sends only the link when asked, and a quote into a page", async () => {
    const { started, fake } = open();
    await started;
    fireEvent.click(within_().getByRole("radio", { name: "Only the link" }));
    fireEvent.change(within_().getByLabelText("Send to"), { target: { value: "page:library/reading.md" } });
    await send();
    expect(fake.calls.find((c) => c.path === "/v1/capture")!.body).toEqual({ url: TAB.url, title: "Slip-box basics", target: { kind: "page", path: "library/reading.md" } });
  });

  it("starts on the page when nothing is selected, and has no selection to pick", async () => {
    const { started } = open(undefined, undefined, { page: { ...READ, selectionHtml: "", selectionText: "" } });
    await started;
    const selection = within_().getByRole("radio", { name: "The selection (none)" }) as HTMLInputElement;
    expect(selection.disabled).toBe(true);
    expect((within_().getByRole("radio", { name: "The page" }) as HTMLInputElement).checked).toBe(true);
  });

  it("keeps to the link for a page the browser will not let it read", async () => {
    const { started, fake } = open(undefined, undefined, { page: null });
    await started;
    expect((within_().getByRole("radio", { name: "The page" }) as HTMLInputElement).disabled).toBe(true);
    expect((within_().getByRole("radio", { name: "Only the link" }) as HTMLInputElement).checked).toBe(true);
    await send();
    expect(fake.calls.find((c) => c.path === "/v1/capture")!.body).toEqual({ url: TAB.url, title: "Slip-box basics", target: { kind: "inbox" } });
  });

  it("sends nothing from a page that is not a web page", async () => {
    const { started, fake } = open(undefined, undefined, { tab: { id: 1, url: "chrome://extensions", title: "Extensions" }, page: null });
    await started;
    expect((within_().getByRole("button", { name: "Send to KastenFlow" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within_().getByText("Only web pages can be sent.")).toBeTruthy();
    expect(fake.calls.map((c) => c.path)).toEqual(["/v1/targets"]);
  });

  it("will not send tags that cannot be tags, and says which", async () => {
    const { started, fake } = open();
    await started;
    type("Tags", "ok a:b");
    fireEvent.submit(root.querySelector("form")!);
    expect((await within_().findByRole("alert")).textContent).toContain("These cannot be tags: a:b");
    expect(fake.calls.map((c) => c.path)).toEqual(["/v1/targets"]);
  });

  it("says what Kasten said when it cannot keep a capture, and lets the person send again", async () => {
    let refuse = true;
    const { started, fake } = open(undefined, (call) => (call.path === "/v1/capture" && refuse ? { status: 422, body: { error: "There is nothing to keep in that selection" } } : undefined));
    await started;
    fireEvent.submit(root.querySelector("form")!);
    expect((await within_().findByRole("alert")).textContent).toBe("There is nothing to keep in that selection");
    expect((within_().getByRole("button", { name: "Send to KastenFlow" }) as HTMLButtonElement).disabled).toBe(false);
    refuse = false;
    await send();
    expect(fake.calls.filter((c) => c.path === "/v1/capture")).toHaveLength(2);
  });

  it("is told a page is saved already, sends nothing more, and keeps a snapshot only when asked", async () => {
    const card = { path: "inbox/slip-box-basics.md", title: "Slip-box basics", captured: "2026-09-01" };
    let saved = true;
    const { started, fake, storage } = open(undefined, (call) => (call.path === "/v1/capture" && saved && !(call.body as { again?: boolean }).again ? { status: 409, body: { error: "Already saved on 2026-09-01", existing: [card] } } : undefined));
    await started;
    const another = [...root.querySelectorAll("button")].find((b) => b.textContent === "Save another snapshot")!;
    expect(another.hidden).toBe(true);
    fireEvent.submit(root.querySelector("form")!);
    await waitFor(() => expect(another.hidden).toBe(false));
    expect(within_().getByRole("status").textContent).toBe("Already saved on 2026-09-01 as “Slip-box basics”. Nothing was sent.");
    expect(fake.calls.filter((c) => c.path === "/v1/capture")).toHaveLength(1);
    // Told, not sent: the place is not remembered, and Send stays open for another place.
    expect(storage.data["lastTarget"]).toBeUndefined();
    expect((within_().getByRole("button", { name: "Send to KastenFlow" }) as HTMLButtonElement).disabled).toBe(false);
    saved = false;
    fireEvent.click(another);
    await waitFor(() => expect(within_().getByRole("button", { name: "Done" }).hidden).toBe(false));
    const sent = fake.calls.filter((c) => c.path === "/v1/capture");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toEqual({ ...(sent[0]!.body as object), again: true });
    expect(another.hidden).toBe(true);
    expect(storage.data["lastTarget"]).toEqual({ kind: "inbox" });
  });

  describe("Save as paper", () => {
    const paper = { meta: [["citation_title", "Slip-box basics"]] as [string, string][], ld: [] };
    const button = () => [...root.querySelectorAll("button")].find((b) => b.textContent === "Save as paper")!;

    it("is offered only when the page gave tags to send, and only for a web page", async () => {
      const without = open();
      await without.started;
      expect(button().hidden).toBe(true);
      root.replaceChildren();
      // Tags that say nothing of a paper are no reason to offer it.
      const ordinary = open(undefined, undefined, { page: { ...READ, paper: { meta: [["viewport", "width=device-width"]], ld: ['{"@type":"WebSite","name":"A site"}'] } } });
      await ordinary.started;
      expect(button().hidden).toBe(true);
      root.replaceChildren();
      const offered = open(undefined, undefined, { page: { ...READ, paper } });
      await offered.started;
      expect(button().hidden).toBe(false);
      root.replaceChildren();
      const notWeb = open(undefined, undefined, { tab: { id: 1, url: "chrome://extensions", title: "Extensions" }, page: { ...READ, paper } });
      await notWeb.started;
      expect(button().hidden).toBe(true);
    });

    it("sends the page's address, the title as edited and its tags, nothing of its text, and says to check it in KastenFlow", async () => {
      const { started, fake, close } = open(undefined, (call) => (call.path === "/v1/capture" ? { body: { ok: true, path: "", title: "", place: "KastenFlow, to check as a paper" } } : undefined), { page: { ...READ, paper } });
      await started;
      type("Title", "My paper");
      // The form there has no room for a note, so it is not dropped in silence.
      type("Note", "Why I keep it");
      fireEvent.click(button());
      expect(within_().getByRole("alert").textContent).toContain("A paper goes without a note");
      expect(fake.calls.filter((c) => c.path === "/v1/capture")).toEqual([]);
      type("Note", "");
      fireEvent.click(button());
      await waitFor(() => expect(within_().getByRole("button", { name: "Done" }).hidden).toBe(false));
      const sent = fake.calls.filter((c) => c.path === "/v1/capture");
      expect(sent).toHaveLength(1);
      expect(sent[0]!.body).toEqual({ url: TAB.url, title: "My paper", paper });
      expect(within_().getByText(/Sent to KastenFlow, to check as a paper\. Open KastenFlow to check the details and add the paper; nothing is saved until you do\./)).toBeTruthy();
      expect(button().hidden).toBe(true);
      press("Done");
      expect(close).toHaveBeenCalled();
    });

    it("says what Kasten said when it cannot take the paper, and lets the person try again", async () => {
      let refuse = true;
      const { started, fake } = open(undefined, (call) => (call.path === "/v1/capture" && refuse ? { status: 413, body: { error: "That page has more tags than a paper is read from" } } : undefined), { page: { ...READ, paper } });
      await started;
      fireEvent.click(button());
      expect((await within_().findByRole("alert")).textContent).toBe("That page has more tags than a paper is read from");
      expect(button().disabled).toBe(false);
      refuse = false;
      fireEvent.click(button());
      await waitFor(() => expect(within_().getByRole("button", { name: "Done" }).hidden).toBe(false));
      expect(fake.calls.filter((c) => c.path === "/v1/capture")).toHaveLength(2);
    });
  });

  it("goes back to pairing, with what Kasten said, when its token is no good", async () => {
    const { started, storage } = open(undefined, (call) => (call.path === "/v1/targets" ? { status: 401, body: { error: "This extension is not paired, or its pairing was revoked." } } : undefined));
    await started;
    expect((await within_().findByRole("alert")).textContent).toContain("revoked");
    expect(within_().getByLabelText("Pairing code")).toBeTruthy();
    expect(storage.data["token"]).toBeUndefined();
  });

  it("goes back to pairing when the token stops working at the moment of sending", async () => {
    const { started, storage } = open(undefined, (call) => (call.path === "/v1/capture" ? { status: 401, body: { error: "Pair again." } } : undefined));
    await started;
    fireEvent.submit(root.querySelector("form")!);
    await waitFor(() => expect(within_().getByLabelText("Pairing code")).toBeTruthy());
    expect(storage.data["token"]).toBeUndefined();
    expect(within_().getByRole("alert").textContent).toBe("Pair again. “Slip-box basics” waits in this browser. It is sent once the browser is paired.");
    expect(await within_().findByText("One clip waits in this browser for KastenFlow:")).toBeTruthy();
  });

  it("says Kasten is not there, and tries again when asked", async () => {
    let closed = true;
    const { started, fake } = open(undefined, () => (closed ? "closed" : undefined));
    await started;
    expect((await within_().findByRole("alert")).textContent).toContain("KastenFlow did not answer at 127.0.0.1:7434");
    closed = false;
    press("Try again");
    expect(await within_().findByRole("button", { name: "Send to KastenFlow" })).toBeTruthy();
    expect(fake.calls.filter((c) => c.path === "/v1/targets")).toHaveLength(2);
  });

  it("keeps a clip while Kasten is closed, for the place that was used last, and sends it when it opens next", async () => {
    let closed = true;
    const { started, storage } = open({ token: TOKEN, vault: "Notes", lastTarget: { kind: "project", project: "trip" } }, () => (closed ? "closed" : undefined));
    await started;
    const where = within_().getByLabelText("Send to") as HTMLSelectElement;
    expect([...where.options].map((o) => o.value)).toEqual(["inbox", "project:trip"]);
    expect(where.value).toBe("project:trip");
    press("Keep for KastenFlow");
    await waitFor(() => expect(within_().getByRole("button", { name: "Done" }).hidden).toBe(false));
    expect(within_().getByText("“Slip-box basics” waits in this browser. It is sent with your next clip, when you open this popup, or when the browser starts.")).toBeTruthy();
    expect(kept<Clip>(storage, "clip:")).toMatchObject([{ request: { url: TAB.url, target: { kind: "project", project: "trip" } } }]);

    // The next time it is still closed: the clip is listed. Then Kasten is there.
    root.replaceChildren();
    const next = open(storage.data, () => (closed ? "closed" : undefined));
    await next.started;
    expect(await within_().findByText("One clip waits in this browser for KastenFlow:")).toBeTruthy();
    closed = false;
    press("Try again");
    expect(await within_().findByText("Sent to trip: Slip-box basics")).toBeTruthy();
    expect(kept(next.storage, "clip:")).toEqual([]);
  });

  it("has kept the clip before it is sent, so that closing the popup loses nothing", async () => {
    const { started, storage } = open(undefined, (call) => {
      if (call.path === "/v1/capture") expect(kept<Clip>(storage, "clip:")).toMatchObject([{ request: { url: TAB.url } }]);
      return undefined;
    });
    await started;
    await send();
    expect(kept(storage, "clip:")).toEqual([]);
    // Said here once, and not again when the popup opens next.
    expect(kept(storage, "said:")).toEqual([]);
  });

  it("says so when Kasten is closed and the browser has no room for a clip", async () => {
    const { started, storage } = open(undefined, () => "closed");
    await started;
    storage.set = () => Promise.reject(new Error("QUOTA_BYTES quota exceeded"));
    fireEvent.submit(root.querySelector("form")!);
    expect(await within_().findByText(FULL)).toBeTruthy();
    expect((within_().getByRole("button", { name: "Keep for KastenFlow" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("lists a clip that needs a word from the person, with what can be done", async () => {
    const clip = { id: "a", at: 1, note: "", part: true, held: "saved", why: "Already saved on 2026-09-01 as “Notes”", request: { url: "https://example.com/n", title: "Notes", text: "A passage." } } satisfies Clip;
    const stored = { token: TOKEN, "clip:a": clip, "clip:b": { ...clip, id: "b", at: 2, held: "refused", why: "There is nothing to keep", request: { ...clip.request, title: "Empty" } } };
    const { started, fake, storage } = open(stored);
    await started;
    expect(await within_().findByText("2 clips wait in this browser for KastenFlow:")).toBeTruthy();
    // Nothing is sent by itself.
    expect(fake.calls.map((c) => c.path)).toEqual(["/v1/targets"]);
    press("Save another snapshot: Notes");
    expect(await within_().findByText("Sent to Captures: Notes")).toBeTruthy();
    expect(fake.calls.at(-1)!.body).toEqual({ ...clip.request, again: true });
    within_().getByRole("button", { name: "Remove from this browser: Empty" }).focus();
    press("Remove from this browser: Empty");
    await waitFor(() => expect(within_().queryByText(/in this browser for KastenFlow/)).toBeNull());
    expect(kept(storage, "clip:")).toEqual([]);
    // The keys stay in the popup when the button they were on goes.
    expect(document.activeElement?.textContent).toBe("Send to KastenFlow");
  });

  it("shows its form whatever the list of places looks like", async () => {
    const { started } = open(undefined, () => ({ body: { inbox: null, projects: [null, { id: 4 }, { id: "trip" }], pages: "none" } }));
    await started;
    expect([...(within_().getByLabelText("Send to") as HTMLSelectElement).options].map((o) => [o.value, o.textContent])).toEqual([
      ["inbox", "Captures (a note in your Inbox)"],
      ["project:trip", "trip"],
    ]);
  });

  it("forgets the token when unpaired here, and says to revoke it in Kasten too", async () => {
    const { started, storage } = open();
    await started;
    press("Unpair this browser");
    await waitFor(() => expect(within_().getByLabelText("Pairing code")).toBeTruthy());
    expect(storage.data["token"]).toBeUndefined();
    expect(within_().getByText(/Revoke it in KastenFlow's Settings/)).toBeTruthy();
  });

  it("tells how each clip went that was sent since, once", async () => {
    const result = (id: string, ok: boolean, text: string, at: number) => ({ [`said:${id}`]: { id, ok, text, at } });
    // "lastResult" is what an earlier version kept.
    const stored = { token: TOKEN, vault: "Notes", ...result("a", true, "Sent to Captures: One", 1), ...result("b", true, "Sent to Captures: Two", 2), lastResult: { ok: false, text: "Only web pages can be sent.", at: 0 } };
    const first = open(stored);
    await first.started;
    expect(within_().getByRole("alert").textContent).toBe("Only web pages can be sent.");
    expect(within_().getAllByRole("status").map((line) => line.textContent)).toEqual(["Sent to Captures: Two", "Sent to Captures: One"]);
    expect(Object.keys(first.storage.data).sort()).toEqual(["token", "vault"]);
    root.replaceChildren();
    const again = open(first.storage.data);
    await again.started;
    expect(within_().queryByText(/Sent to/)).toBeNull();
  });
});

describe("a tab that shows a PDF", () => {
  const PDF: Tab = { id: 9, url: "https://example.com/papers/a.pdf?download=1", title: "A paper" };
  const keep = async () => fireEvent.click(await within_().findByRole("button", { name: "Keep this PDF" }));

  it("offers to keep it, and Kasten is asked to fetch it: no place, no tags, nothing of the page", async () => {
    const { fake, storage } = open(undefined, undefined, { tab: PDF, page: null });
    await keep();
    await waitFor(() => expect(root.textContent).toContain("Kept in Sources: A paper"));
    const call = fake.calls.at(-1)!;
    expect([call.path, call.body]).toEqual(["/v1/pdf", { url: PDF.url, title: "A paper" }]);
    expect(storage.data["lastTarget"]).toBeUndefined();
    expect(within_().queryByRole("button", { name: "Picture of an area" })).toBeNull();
  });

  it("asks again while it is fetched, with the same id, and says when it was there already", async () => {
    let asked = 0;
    const { fake } = open(undefined, ({ path }) => (path !== "/v1/pdf" ? undefined : ++asked < 3 ? { status: 202, body: { ok: false, fetching: true } } : { body: { ok: true, path: "sources/a.pdf", title: "A paper", place: "Sources", already: true } }), { tab: PDF, page: { ...READ, contentType: "application/pdf" } });
    await keep();
    await waitFor(() => expect(root.textContent).toContain("Already in KastenFlow: A paper"));
    const ids = fake.calls.filter(({ path }) => path === "/v1/pdf").map(({ headers }) => headers["X-Kasten-Clip"]);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
  });

  it("says plainly when the site keeps it to itself, and keeps nothing waiting", async () => {
    const why = "The site did not hand over the PDF. Download it and drop it into KastenFlow.";
    const { storage } = open(undefined, ({ path }) => (path === "/v1/pdf" ? { status: 422, body: { error: why } } : undefined), { tab: PDF, page: null });
    await keep();
    await waitFor(() => expect(root.textContent).toContain(why));
    expect(kept<Clip>(storage, "clip:")).toEqual([]);
  });

  it("is not taken for one when the browser says it is a page about one", async () => {
    open(undefined, undefined, { tab: PDF, page: { ...READ, contentType: "text/html" } });
    await within_().findByRole("button", { name: "Send to KastenFlow" });
  });
});

describe("a picture of an area", () => {
  it("is drawn in the page: the popup lays the overlay and makes way", async () => {
    const { pickArea, close, fake } = open();
    fireEvent.click(await within_().findByRole("button", { name: "Picture of an area" }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(pickArea).toHaveBeenCalledWith(TAB.id);
    expect(fake.calls.map(({ path }) => path)).toEqual(["/v1/targets"]);
  });

  it("is said when the page lets none be taken", async () => {
    const { close } = open(undefined, undefined, { area: false });
    fireEvent.click(await within_().findByRole("button", { name: "Picture of an area" }));
    await waitFor(() => expect(root.textContent).toContain("does not let an extension take a picture"));
    expect(close).not.toHaveBeenCalled();
  });
});
