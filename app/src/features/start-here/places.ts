// The first steps, and where each one is done: one row a step. A place that
// moves or gets another name needs a change here only. The name and the key
// come from the command, so they are never written twice.

import type { IconName } from "../../ui/Icon";

export type StepId = "page" | "link" | "note" | "project" | "slide" | "assistant";

export interface Step {
  id: StepId;
  label: string;
  icon: IconName;
  /** The command that does the same: its key is shown beside the step. */
  command?: string;
  /** Said beside the place "Show me" points at. */
  say: string;
  /** Where it is, the best first: the first one in sight is pointed at. */
  at: readonly string[];
  /** What must be open for the place to be there. */
  open: "sidebar" | "home" | "page" | "window";
}

export const STEPS: readonly Step[] = [
  { id: "page", label: "Write a page", icon: "page", command: "new-page", say: "Press + beside Pages, give the page a name and write a line.", at: ['.side-head [aria-label="New page"]'], open: "sidebar" },
  { id: "link", label: "Link two pages", icon: "link", say: "This is a new page. Type [[ here and pick another page, or a new name to make one.", at: [".kasten-pane.is-focused .ProseMirror", ".ProseMirror"], open: "page" },
  { id: "note", label: "Catch a quick note", icon: "inbox", command: "new-card", say: "Type a thought here and press Enter. It waits in the Inbox.", at: ["[data-capture-box]"], open: "home" },
  { id: "project", label: "Start a project", icon: "project", say: "This is a new page. Type /page here to put a page inside it. That makes it a project, with tasks, a board and a timeline.", at: [".kasten-pane.is-focused .ProseMirror", ".ProseMirror"], open: "page" },
  { id: "slide", label: "Make a slide", icon: "present", command: "new-deck", say: "Open Slides and press Blank. One empty slide is a good start.", at: ['[data-nav-main][data-view="slides"]', '.side-foot [aria-label="All views"]'], open: "sidebar" },
  { id: "assistant", label: "Ask the assistant", icon: "chat", command: "chat-dock", say: "Open the chat and ask about your notes. It needs an AI, which you choose yourself.", at: [".kasten-ai-button", '[aria-label="Main chat"]'], open: "window" },
];
