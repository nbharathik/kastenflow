// The two rows in a project's menus, the message the assistant is sent, and
// what is said when no AI is set up.

import { beforeEach, describe, expect, it } from "vitest";

import { useChat } from "../chat/store";
import { resetChat, scriptedChat, type Scripted } from "../chat/test-kit";
import { metaFor } from "../workspace/preview/note-meta";
import { useWorkspace } from "../workspace/store";
import { askToOrganise } from "./ask-organise";
import { organiseItems, projectInFront } from "./menu";
import { useOrganise } from "./request";

const project = metaFor("projects/trip/_project.md", "---\ntitle: Trip to Oslo\ntype: project\n---\n", 0);
const page = metaFor("projects/trip/pages/hotels.md", "---\ntitle: Hotels\n---\n", 0);

let chat: Scripted;

beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat();
  resetChat(chat);
  useOrganise.setState({ request: null });
  useWorkspace.setState({ toasts: [], notes: [project, page], place: { view: "home" } });
});

describe("a project's menu", () => {
  it("offers to tidy by rules, and to organise with AI", () => {
    const items = organiseItems(project);
    expect(items.map((item) => item.label)).toEqual(["Tidy this project…", "Organise with AI…"]);
    items[0]!.onSelect!();
    expect(useOrganise.getState().request).toEqual({ project: "trip", mode: "tidy" });
    expect(chat.requests).toHaveLength(0);
  });

  it("means the project of the page in front when the palette asks", () => {
    expect(projectInFront()).toBeUndefined();
    useWorkspace.setState({ place: { view: "page", path: page.path } });
    expect(projectInFront()?.path).toBe(project.path);
  });
});

describe("organising with AI", () => {
  it("asks for one plan in a chat of its own, and opens no dialog yet", async () => {
    const before = useChat.getState().start({ open: true });
    await askToOrganise(project);
    expect(chat.requests).toHaveLength(1);
    const [request] = chat.requests;
    expect(request!.chat).not.toBe(before);
    for (const words of ["[[Trip to Oslo]]", "`trip`", "outline", "duplicates", "one plan", "`organise_project`"]) expect(request!.text).toContain(words);
    expect(useOrganise.getState().request).toBeNull();
  });

  it("leads to Settings when no AI is set up, and leaves no empty chat behind", async () => {
    chat = scriptedChat([]);
    resetChat(chat);
    await askToOrganise(project);
    expect(chat.requests).toHaveLength(0);
    expect(useChat.getState().order).toEqual([]);
    const notice = useWorkspace.getState().toasts.at(-1)!;
    expect(notice.text).toContain("Set up an AI provider in Settings");
    expect(notice.action?.label).toBe("Set up");
  });
});
