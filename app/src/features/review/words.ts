// Agent work in words: what a proposed op does, the description the core
// wrote for it, and a steady colour for each agent client.

import type { AgentOp, Proposal } from "../../lib/vault/types";
import { count } from "../../lib/count";
import { planFacts } from "../organise/proposal";

const quote = (value: unknown) => `“${String(value ?? "")}”`;
const strings = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);

export { count };

/** "a", "a and b", "a, b and c". */
function joinAnd(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function tagWords(add: string[], remove: string[]): string {
  const tags = (list: string[]) => list.map((t) => `#${t.replace(/^#/, "")}`).join(", ");
  if (add.length && remove.length) return `Add ${tags(add)}, remove ${tags(remove)}`;
  if (add.length) return `Add ${add.length === 1 ? "tag" : "tags"} ${tags(add)}`;
  if (remove.length) return `Remove ${remove.length === 1 ? "tag" : "tags"} ${tags(remove)}`;
  return "Change tags";
}

/** Markdown that is one widget and nothing else. */
const isWidgetText = (text: unknown) => /^\s*(`{3,}|~{3,})\s*widget\b[\s\S]*\1\s*$/.test(String(text ?? ""));

/** "replace_section" as "Replace section". */
const sentence = (name: string) => {
  const words = name.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** What an op does, e.g. "Replace section “Method”" or "Move to trash".
 * Takes the op as a proposal stores it (`kind` and its arguments); the
 * names in commit trailers (`trash_note`, …) work too. */
export function opWords(op: AgentOp): string {
  switch (op.kind) {
    case "capture":
      return "Add a quick note";
    case "create_note": {
      const made = `Create ${op.type === "card" ? "card" : "page"} ${quote(op.title)}`;
      return op.template ? `${made} from the template ${quote(op.template)}` : made;
    }
    case "template":
    case "create_template":
    case "update_template":
      return `${op.base || op.kind === "update_template" ? "Change" : "Create"} the template ${quote(op.name)}`;
    case "append":
      if (isWidgetText(op.markdown)) return "Add a widget at the end";
      return op.heading ? `Add to section ${quote(op.heading)}` : "Add to the end";
    case "replace_section":
      return `Replace section ${quote(op.heading)}`;
    case "update_props": {
      const keys = Object.keys((op.props as Record<string, unknown> | undefined) ?? {});
      return keys.length ? `Set ${joinAnd(keys)}` : "Set properties";
    }
    case "tags":
      return tagWords(strings(op.add), strings(op.remove));
    case "rename":
    case "rename_note":
      return `Rename to ${quote(op.title)}`;
    case "move":
    case "move_note":
      return op.project ? `Move to project ${quote(op.project)}` : "Move to the library";
    case "journal_append":
      return `Add to the journal for ${String(op.date ?? "today")}`;
    case "trash":
    case "trash_note": {
      const path = String(op.path ?? "");
      return path.endsWith(".canvas") ? "Move board to trash" : path.endsWith(".deck") ? "Move deck to trash" : path.endsWith(".drawio") ? "Move diagram to trash" : "Move to trash";
    }
    case "create_diagram":
      return `Create the diagram ${quote(op.title)}`;
    case "update_diagram":
      return "Rewrite the diagram";
    case "edit_diagram":
      return sentence(String(op.summary ?? "")) || "Change the diagram";
    case "edit_deck":
      return sentence(String(op.summary ?? "")) || "Change the deck";
    case "make_animation": {
      const title = quote((op.settings as { title?: unknown } | undefined)?.title);
      return op.place ? `Make the animation ${title} and place it` : `Make the animation ${title}`;
    }
    case "edit_animation":
      return op.code ? "Change the program of the animation" : "Change the animation";
    case "create_deck":
      return `Create the deck ${quote(op.title)}`;
    case "edit":
    case "propose_edit":
      return "Rewrite the whole note";
    case "tag_schema":
    case "update_tag_schema":
      return `Change the schema of #${String(op.tag ?? "")}`;
    case "create_board":
      return `Create board ${quote(op.title)}`;
    case "add_to_board": {
      const n = strings(op.notes).length;
      return `Put ${count(n, "note")} on the board`;
    }
    case "connect":
      return `Connect ${String(op.from ?? "")} → ${String(op.to ?? "")}`;
    case "group":
    case "group_on_board":
      return `Make a section ${quote(op.label)}`;
    case "batch":
      return `Make ${count(Array.isArray(op.ops) ? op.ops.length : 0, "change")} together, or none`;
    case "organise_project": {
      const { project, changes } = planFacts(op);
      return `A plan for the project ${quote(project)}: ${count(changes, "change")}`;
    }
    case "set_parent":
      return op.parent ? "Put inside another page" : "Take out of its page";
    case "reorder_children":
      return strings(op.ids).length ? "Put the sub-pages in order" : "Put the sub-pages back in alphabetical order";
    case "create_project":
      return `Create the project ${quote(op.title)}${op.setup ? ` from the ${quote(op.setup)} setup` : ""}`;
    case "save_project_setup":
      return `Save the project as the setup ${quote(op.title)}`;
    case "set_project_state": {
      const state = (op.state as Record<string, unknown> | undefined) ?? {};
      const names: Record<string, string> = { status: "status", health: "health", nextAction: "next action", next_action: "next action", reviewed: "review day", lastReview: "review day", reviewAfter: "next review", review_after: "next review", pausedUntil: "day to come back", pausedFor: "reason for the pause" };
      const keys = Object.keys(state).map((k) => names[k] ?? k);
      return keys.length ? `Set the project's ${joinAnd([...new Set(keys)])}` : "Change the project's state";
    }
    case "project_standing": {
      const said = (op.standing as Record<string, unknown> | undefined) ?? {};
      return `Say how the project stands: ${String(said.state ?? "")}`;
    }
    case "set_tag_views":
      return `Change the views of #${String(op.tag ?? "").replace(/^#/, "")}`;
    case "rename_tag":
      return `Rename #${String(op.tag ?? "").replace(/^#/, "")} to #${String(op.to ?? "").replace(/^#/, "")} everywhere`;
    case "set_view_order":
      return strings(op.ids).length ? `Put the rows of #${String(op.tag ?? "").replace(/^#/, "")} in order` : `Take the hand-made row order off #${String(op.tag ?? "").replace(/^#/, "")}`;
    case "edit_page": {
      const steps = (Array.isArray(op.steps) ? op.steps : []) as Record<string, unknown>[];
      const n = steps.length;
      if (n && steps.every((s) => s?.op === "widget")) return "Change a widget on the page";
      if (n === 1 && isWidgetText(steps[0]?.markdown)) return steps[0]?.op === "replace" ? "Write a widget again" : "Add a widget to the page";
      return n ? `Edit the page in ${count(n, "step")}` : "Edit the page";
    }
    case "merge_notes":
      return `Merge ${count(strings(op.from).length, "note")} into this one`;
    case "split_page": {
      const n = Array.isArray(op.blocks) ? op.blocks.length : 0;
      if (n) return op.into ? `Move ${count(n, "block")} to the end of another page` : `Move ${count(n, "block")} to a new page ${quote(op.title)}`;
      const headings = strings(op.headings);
      return headings.length ? `Split off ${joinAnd(headings.map(quote))} as sub-pages` : "Split into sub-pages at its headings";
    }
    case "duplicate_note":
      return "Make a copy";
    case "restore_note":
      return "Bring back from the trash";
    case "set_note_meta":
      return op.value ? `Set the ${String(op.key ?? "setting")} to ${String(op.value)}` : `Take off the ${String(op.key ?? "setting")}`;
    case "apply_template":
      return `Fill the page from the template ${quote(op.template)}`;
    case "journal_day":
      return `Open the journal for ${String(op.date ?? "today")}`;
    case "set_task":
      return op.done === false ? "Untick a to-do" : "Tick a to-do";
    case "add_comment":
      return `${op.reply_to ? "Answer a comment" : "Comment"}: ${quote(op.text)}`;
    case "resolve_comment":
      return op.resolved === false ? "Open a comment again" : "Resolve a comment";
    case "create_collection":
      return `Save the search ${quote(op.name)}`;
    case "update_collection":
      return "Change a saved search";
    case "add_reference":
      return `Add the reference ${String(op.key ?? "")} to the bibliography`;
    case "board_changes":
      return String(op.summary ?? "").trim() ? sentence(String(op.summary)) : "Change the board";
    case "rename_board":
      return `Rename the whiteboard to ${quote(op.title)}`;
    case "move_board":
      return op.project ? `Move the whiteboard to project ${quote(op.project)}` : "Move the whiteboard to the library";
    case "duplicate_board":
      return "Make a copy of the whiteboard";
    case "rename_diagram":
      return `Rename the diagram to ${quote(op.title)}`;
    case "move_diagram":
      return op.project ? `Move the diagram to project ${quote(op.project)}` : "Move the diagram to the library";
    case "duplicate_diagram":
      return "Make a copy of the diagram";
    case "undo_session":
      return "Take back all the changes of a session";
    case "request_smart_pages":
      return op.project ? `Turn on smart pages for the project ${quote(op.project)}` : "Turn on smart pages";
    default:
      return sentence(op.kind);
  }
}

/** The core's description of a change, without the unified diff it may
 * add after it (creates carry both). Empty when the diff is all there is. */
export function descriptionOf(diff: string): string {
  if (diff.startsWith("--- ")) return "";
  const cut = diff.indexOf("\n\n--- ");
  return (cut >= 0 ? diff.slice(0, cut) : diff).trim();
}

/** A commit summary such as "edit: Paper draft" as its verb and the rest. */
export function splitSummary(summary: string): { verb: string | null; text: string } {
  const m = /^([a-z][a-z_]*): (.+)$/s.exec(summary);
  return m ? { verb: m[1]!, text: m[2]! } : { verb: null, text: summary };
}

/** An agent's client name from a commit author such as `agent:claude-code`. */
export const clientOf = (author: string) => author.replace(/^agent:/, "");

/** One line for toasts: the note, then what changes. */
export function proposalLine(p: Proposal): string {
  return p.target ? `“${p.target.title}”: ${opWords(p.op)}` : opWords(p.op);
}

/** Hues far enough apart to tell a handful of clients apart. */
const HUES = [212, 266, 152, 24, 328, 188, 44, 0];

/** A steady hue for an agent client's badge. */
export function clientHue(client: string): number {
  let hash = 0;
  for (const ch of client) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return HUES[hash % HUES.length]!;
}
