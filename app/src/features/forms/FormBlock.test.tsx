// A form filled in with the keys alone, from the first field to the next entry.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { FOCUSABLE } from "../../ui/focus-trap";
import { useTags } from "../tags/store";
import { change } from "../widgets/model/change";
import { read } from "../widgets/model/read";
import type { WidgetHost } from "../widgets/view/host";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { forgetForms } from "./drafts";
import { FormBlock } from "./FormBlock";
import { FormSetup } from "./FormSetup";

/** The keys of a person: letters go where the focus is, Tab to the next control. */
const user = {
  async keyboard(keys: string) {
    let altKey = false;
    for (const [token, named] of keys.matchAll(/\{([^}]+)\}|[\s\S]/g)) {
      if (named === "Alt>" || named === "/Alt") {
        altKey = named === "Alt>";
        continue;
      }
      const at = document.activeElement as HTMLInputElement;
      const key = named ?? token;
      await act(async () => {
        const goes = fireEvent.keyDown(at, { key, altKey });
        if (!goes) return;
        if (key === "Tab") {
          const stops = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0);
          stops[stops.indexOf(at) + 1]?.focus();
        } else if (at.type === "checkbox") {
          if (key === " ") at.click();
        } else if (named === undefined) fireEvent.input(at, { target: { value: at.value + key } });
      });
    }
  },
  async click(el: HTMLElement) {
    await act(async () => {
      el.focus();
      el.click();
    });
  },
  async type(el: HTMLElement, keys: string) {
    await this.click(el);
    await this.keyboard(keys);
  },
};

const TAG = "name: book\nproperties:\n  - {key: author, type: text}\n  - {key: status, type: select, options: [To read, Reading, Read]}\n  - {key: topics, type: multi_select, options: [History, Novel]}\n  - {key: pages, type: number}\n  - {key: read_on, type: date}\n  - {key: owned, type: checkbox}\n";
const PATH = "library/book-form.md";
const LINES = "form\ntag: book\nhelp: One each\nask: author (required)\nask: status\nask: topics\nask: pages\nask: read_on\nask: owned";
const page = (lines: string) => `---\ntitle: Book form\n---\n\`\`\`widget\n${lines}\n\`\`\`\n`;

let vault: VaultClient;
let lines = LINES;
const host = (more: Partial<WidgetHost> = {}): WidgetHost => ({ place: "page", editable: true, fills: true, pagePath: PATH, pageBody: () => `\`\`\`widget\n${lines}\n\`\`\`\n`, change: () => {}, source: () => lines, replace: () => {}, ...more });
const form = (more?: Partial<WidgetHost>) => <FormBlock part={read(lines).part!} host={host(more)} />;
const books = async () => (await vault.list()).filter((n) => n.tags.includes("book"));
const field = (name: string | RegExp) => screen.getByRole<HTMLInputElement>(/status|topics|read_on/.test(String(name)) ? "combobox" : "textbox", { name });

beforeEach(async () => {
  lines = LINES;
  localStorage.clear();
  forgetForms();
  useTags.setState({ schemas: null });
  vault = new MemoryVault({ "tags/book.yaml": TAG, [PATH]: page(LINES) });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("is filled in with the keys from start to Enter, and is ready for the next", async () => {
  render(form());
  await waitFor(() => expect(field(/Title/)).toBe(document.activeElement));
  await screen.findByRole("combobox", { name: /status/ });
  await user.keyboard("Emma{Tab}Jane Austen{Tab}rea{ArrowDown}{Enter}{Tab}nov{Tab}474{Tab}2026-10-02{Enter}{Tab} {Enter}");
  await waitFor(async () => expect(await books()).toHaveLength(1));
  expect((await books())[0]).toMatchObject({ title: "Emma", props: { author: "Jane Austen", status: "Read", topics: ["Novel"], pages: 474, read_on: "2026-10-02", owned: true } });
  expect(field(/Title/)).toBe(document.activeElement);
  expect(field(/Title/).value).toBe("");
  expect(field(/author/).value).toBe("");
  await user.keyboard("Persuasion{Tab}Jane Austen{Enter}");
  await waitFor(async () => expect(await books()).toHaveLength(2));
});

test("says at the field what is wrong and writes nothing", async () => {
  const create = vi.spyOn(vault, "create");
  render(form());
  await screen.findByRole("combobox", { name: /status/ });
  await user.type(field(/pages/), "many");
  await user.type(field(/read_on/), "soonish");
  await user.click(field(/Title/));
  await user.keyboard("Emma{Enter}");
  expect(create).not.toHaveBeenCalled();
  expect(field(/author/)).toBe(document.activeElement);
  for (const [name, why] of [["author", "This has to be filled in"], ["pages", "“many” is no number"], ["read_on", "no day"]] as const) {
    const at = field(new RegExp(name));
    expect(at.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(at.getAttribute("aria-describedby")!)!.textContent).toContain(why);
  }
});

test("keeps what is typed when it goes away, also a day half typed", async () => {
  const first = render(form());
  await screen.findByRole("combobox", { name: /status/ });
  await user.type(field(/author/), "Austen");
  await user.type(field(/read_on/), "2 oc");
  first.unmount();
  forgetForms();
  render(form());
  expect(field(/author/).value).toBe("Austen");
  expect((await screen.findByRole<HTMLInputElement>("combobox", { name: /read_on/ })).value).toBe("2 oc");
});

test("a page the vault refuses is in the fields again, with the reason", async () => {
  vi.spyOn(vault, "create").mockRejectedValue(new Error("The disk is full"));
  useWorkspace.setState({ client: vault });
  render(form());
  await screen.findByRole("combobox", { name: /status/ });
  await user.type(field(/Title/), "Emma{Tab}Austen{Enter}");
  expect((await screen.findByText(/The disk is full/)).getAttribute("role")).toBe("alert");
  expect([field(/Title/).value, field(/author/).value]).toEqual(["Emma", "Austen"]);
});

test("opens without a property that is gone, says so, and adds what it can", async () => {
  lines = `${LINES}\nask: shelf`;
  const settings = vi.fn();
  render(form({ settings }));
  expect(await screen.findByText("#book has no “shelf” to fill in any more")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Set up the form" }));
  expect(settings).toHaveBeenCalled();
  await user.type(field(/Title/), "Emma{Tab}Austen{Enter}");
  await waitFor(async () => expect(await books()).toHaveLength(1));
});

test("is set up on itself: order, required, asked or not, and a property that is gone", async () => {
  lines = "form\ntag: book\n# mine\nask: author\nask: shelf\nask: pages";
  const onDone = vi.fn();
  const draw = () => <FormSetup part={read(lines).part!} onDone={onDone} onText={() => {}} host={host({ change: (at, changes) => act(() => { lines = change(lines, at, changes); view.rerender(draw()); }) })} />;
  const view = render(draw());
  await screen.findByText(/“shelf” is no property/);
  await user.click(screen.getByRole("button", { name: "Do not ask for shelf" }));
  screen.getByRole("switch", { name: "pages" }).focus();
  await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
  expect(screen.getByRole("switch", { name: "pages" })).toBe(document.activeElement);
  await user.click(screen.getByRole("checkbox", { name: "author is required" }));
  await user.click(screen.getByRole("switch", { name: "status" }));
  await user.type(screen.getByRole("textbox", { name: /Help/ }), "One each{Enter}");
  expect(onDone).toHaveBeenCalled();
  expect(read(lines).part!.settings.filter((s) => s.key === "ask").map((s) => s.value)).toEqual(["pages", "author (required)", "status"]);
  expect(lines).toContain("# mine");
  expect(lines).toContain("help: One each");
});
