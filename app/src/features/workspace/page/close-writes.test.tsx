// Closing the desktop window: the app says what is about to happen, and hears
// back only once what waits is written, the chats too. While something cannot
// be written, the person is asked before the app goes.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ steps: [] as string[], /** What the pages in windows of their own could not save. */ windows: [] as string[], heard: new Map<string, (event: { payload: unknown }) => void>() }));
vi.mock("../../../lib/api", async (original) => ({ ...(await original<object>()), inTauri: () => true, inWindow: () => true }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, run: (event: { payload: unknown }) => void) => {
    app.heard.set(name, run);
    return () => {};
  },
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: { says?: string; unsaved?: string[] } = {}) => {
    if (command === "closing_answer") app.steps.push(args.says!);
    if (command === "close_page_windows") return app.windows;
    if (command === "pages_saved") app.steps.push(`saved but ${JSON.stringify(args)}`);
  },
}));

import { useWritesOnClose } from "./close-writes";
import { LeaveQuestion } from "./LeaveQuestion";
import { registerLastWrite, registerWriter } from "./open-page";
import { unsavedFor } from "./unsaved";

function Window() {
  useWritesOnClose();
  return (
    <>
      <input aria-label="A field" onBlur={() => app.steps.push("left the field")} />
      <LeaveQuestion />
    </>
  );
}

let forget: (() => void)[] = [];
beforeEach(() => {
  localStorage.clear();
  app.steps = [];
  app.windows = [];
  app.heard.clear();
});
afterEach(() => {
  for (const run of forget) run();
  forget = [];
  cleanup();
});

const slow = (name: string) => async () => {
  await new Promise((done) => setTimeout(done, 20));
  app.steps.push(name);
};

const full = () => Promise.reject(new Error("disk full"));

/** An editor with edits waiting until `flush` has written them; `words` are what it has to keep. */
function editor(flush: () => Promise<void>, title = "Page", words?: string): () => void {
  let waiting = true;
  const stop = registerWriter({
    file: () => ({ path: `boards/${title}.canvas`, title }),
    flush: () => flush().then(() => void (waiting = false)),
    unsaved: () => waiting,
    ...(words === undefined ? {} : { words: () => words }),
  });
  return () => {
    waiting = false;
    stop();
  };
}

/** What the desktop app sends. */
async function sends(name: string, payload: unknown): Promise<void> {
  await vi.waitFor(() => expect(app.heard.has(name)).toBe(true));
  await act(async () => app.heard.get(name)!({ payload }));
}
/** The app asks once it heard that something is not saved. */
async function asks(then: string): Promise<void> {
  app.steps = [];
  await sends("kasten://closing", then);
  await vi.waitFor(() => expect(app.steps.at(-1)).toBe("unsaved"));
  await sends("kasten://closing-asks", then);
}
const answers = (...steps: string[]) => vi.waitFor(() => expect(app.steps).toEqual(steps));
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

it("says that it is writing, and answers once the pages and what else waits are written", async () => {
  forget = [editor(slow("page")), registerLastWrite(slow("chat"))];
  render(<Window />);
  await sends("kasten://closing", "quit");
  await answers("writing", "page", "chat", "written");
});

it("has a field that saves as it is left do so before the app quits, and leaves the cursor alone when it only hides", async () => {
  render(<Window />);
  screen.getByLabelText("A field").focus();
  await sends("kasten://closing", "hide");
  await answers("writing", "written");
  expect(document.activeElement).toBe(screen.getByLabelText("A field"));
  await sends("kasten://closing", "quit");
  await answers("writing", "written", "writing", "left the field", "written");
});

it("writes the rest when one file cannot be saved, keeps its words, and asks before the app quits", async () => {
  let works = false;
  forget = [editor(() => (works ? Promise.resolve() : full()), "Plan", "Milk"), registerLastWrite(slow("chat"))];
  render(<Window />);
  await sends("kasten://closing", "quit");
  await answers("writing", "chat", "unsaved");
  expect(unsavedFor("boards/Plan.canvas")).toMatchObject({ body: "Milk", title: "Plan", words: true });
  // Nothing is asked until the app has brought the window forward.
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await sends("kasten://closing-asks", "quit");
  expect(screen.getByRole("alertdialog", { name: "“Plan” could not be saved" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Try again" }));

  app.steps = [];
  await press("Try again");
  await answers("chat");
  expect(await screen.findByText(/still could not be saved/)).toBeTruthy();
  works = true;
  await press("Try again");
  await answers("chat", "chat", "written");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  // Saved after all: there is nothing to offer at the next start.
  expect(unsavedFor("boards/Plan.canvas")).toBeNull();
});

it("quits without them when the person says so, and stays when they do not", async () => {
  forget = [editor(full, "Plan"), editor(full, "List")];
  render(<Window />);
  await asks("restart");
  expect(screen.getByRole("alertdialog", { name: "“Plan” and “List” could not be saved" })).toBeTruthy();
  app.steps = [];
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await answers("stay");
  expect(screen.queryByRole("alertdialog")).toBeNull();

  await asks("quit");
  app.steps = [];
  await press("Keep the words and quit");
  await answers("go");
});

it("says so when there is no room to keep the words either", async () => {
  const store = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  forget = [editor(full, "Plan", "Milk")];
  render(<Window />);
  await asks("quit");
  expect(screen.getByRole("button", { name: "Quit without them" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Keep the words/ })).toBeNull();
  store.mockRestore();
});

it("tells a backup or an update what could not be written, by its own number", async () => {
  forget = [editor(slow("page")), editor(full, "Plan")];
  render(<Window />);
  await sends("kasten://write-first", 7);
  await answers("page", 'saved but {"id":7,"unsaved":["Plan"]}');
});

it("says before a sync what is not saved, and writes nothing for it", async () => {
  forget = [editor(slow("page"), "Plan")];
  render(<Window />);
  await sends("kasten://unsaved", 8);
  await answers('saved but {"id":8,"unsaved":["Plan"]}');
});

it("does not quit after trying again while a page in its own window still cannot be saved", async () => {
  app.windows = ["projects/trip/Plan.md"];
  render(<Window />);
  await asks("quit");
  app.steps = [];
  await press("Try again");
  expect(await screen.findByText(/still could not be saved/)).toBeTruthy();
  expect(app.steps).toEqual([]);
  app.windows = [];
  await press("Try again");
  await answers("written");
});
