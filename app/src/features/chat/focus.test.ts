// The chat's key: open the chat used last, then go to its message box, then fold it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import { DEFAULT_KEYS } from "../shortcuts/keymap";
import { COMMANDS } from "../workspace/overlays/commands";
import { boxIsWanted, chatShortcut, focusComposer, stopCatching } from "./focus";
import { useFront, type ChatForm } from "./front";

const dock = (form: ChatForm) => `<aside class="kasten-chat-dock" data-chat="${form}"><textarea aria-label="Message"></textarea></aside>`;

function page(html = dock("popup")) {
  document.body.innerHTML = `<input id="elsewhere" />${html}`;
  return { elsewhere: document.getElementById("elsewhere") as HTMLInputElement, box: document.querySelector("textarea") as HTMLTextAreaElement };
}

beforeEach(() => {
  useShell.setState({ chatOpen: false, miniOpen: false });
  useFront.setState({ front: "popup" });
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("the chat shortcut", () => {
  it("opens the chat; with it open and the cursor elsewhere, goes to its box; from the box, folds it", () => {
    const { elsewhere, box } = page();
    elsewhere.focus();
    chatShortcut();
    expect(useShell.getState().miniOpen).toBe(true);
    // It opens with the cursor in its box (the box asks for it).
    elsewhere.focus();
    chatShortcut();
    expect(document.activeElement).toBe(box);
    expect(useShell.getState().miniOpen).toBe(true);
    chatShortcut();
    expect(useShell.getState().miniOpen).toBe(false);
  });

  it("folds the chat when no box is on the page to go to", () => {
    useShell.setState({ miniOpen: true });
    chatShortcut();
    expect(useShell.getState().miniOpen).toBe(false);
  });

  it("puts the cursor after words that wait in the box to be gone on with", () => {
    const { box } = page();
    useShell.setState({ miniOpen: true });
    box.value = "My question: ";
    box.setSelectionRange(0, 0);
    focusComposer();
    expect(document.activeElement).toBe(box);
    expect(box.selectionStart).toBe(box.value.length);
  });

  it("goes to the box of the chat in front, not to the one that comes first on the page", () => {
    const { elsewhere } = page(dock("popup") + dock("side"));
    const [mini, main] = document.querySelectorAll("textarea");
    useShell.setState({ miniOpen: true });
    useShell.setState({ chatOpen: true });
    elsewhere.focus();
    chatShortcut();
    expect(document.activeElement).toBe(main);
    useFront.setState({ front: "popup" });
    elsewhere.focus();
    chatShortcut();
    expect(document.activeElement).toBe(mini);
  });

  it("waits for the chat that is coming, although the other one has a box already", () => {
    const { elsewhere, box } = page(dock("popup"));
    useShell.setState({ miniOpen: true });
    elsewhere.focus();
    useShell.setState({ chatOpen: true });
    focusComposer();
    expect(document.activeElement).not.toBe(box);
    expect(boxIsWanted()).toBe(true);
    stopCatching();
  });

  it("is the command on Mod+Shift+A", () => {
    const { elsewhere, box } = page();
    expect(DEFAULT_KEYS["chat-dock"]).toEqual(["Mod+Shift+A"]);
    useShell.setState({ miniOpen: true });
    elsewhere.focus();
    COMMANDS.find((c) => c.id === "chat-dock")!.run();
    expect(document.activeElement).toBe(box);
  });
});
