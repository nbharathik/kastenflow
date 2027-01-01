// What an agent can do of what a person does to a page, a whiteboard or a smart page, action by action.
// `agent-parity.test.ts` reads the menus and fails when one has an item this table does not know, so a
// new slash entry or page menu row cannot ship without someone saying whether an agent has it too.
// A Rust test (in the MCP server's crate) checks that every tool named after "tool exists:" is a real one.
//
// A value is one of
//   "tool exists: a, b; note"  the tools (comma and space between, then an optional note after a semicolon)
//   "UI only: why"             nothing for an agent to do: looking, moving about, the clipboard, a choice that is the person's
//   "gap: why"                 a person can, an agent cannot yet and it needs a decision before it is built; keep this list short

export type Parity = string;

const EDIT = "tool exists: edit_page, read_page_blocks";
const WIDGET = "tool exists: widget";

/** The slash menu (`menus/catalog.ts`), by choice key. The colour choices share the key `colour`. */
export const SLASH: Readonly<Record<string, Parity>> = {
  text: EDIT,
  h1: EDIT,
  h2: EDIT,
  h3: EDIT,
  bullet: EDIT,
  numbered: EDIT,
  todo: "tool exists: edit_page, set_task",
  toggle: "tool exists: edit_page; the toggle step",
  page: "tool exists: create_note, set_parent",
  quote: EDIT,
  divider: EDIT,
  callout: "tool exists: edit_page; the callout step",
  link: "tool exists: edit_page; a [[Title]] in the text",
  image: "tool exists: add_asset, edit_page",
  animation: "tool exists: animation, edit_page; a picture of its file on a line of its own",
  "ask-animation": "tool exists: animation, edit_page",
  "write-animation": "tool exists: animation, edit_page",
  embed: "tool exists: edit_page; the embed step",
  file: "gap: attaching a file that is not a picture (a PDF, a spreadsheet)",
  code: EDIT,
  "columns-2": "tool exists: edit_page; the wrap_columns step",
  "columns-3": "tool exists: edit_page; the wrap_columns step",
  "pages-view": "tool exists: edit_page; the links between two view comments",
  table: "tool exists: edit_page; the table steps",
  math: EDIT,
  "inline-equation": EDIT,
  "table-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  "kanban-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  "list-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  "gallery-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  "calendar-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  "chart-view": "tool exists: edit_page, query_tag; an embed of the tag's view",
  database: "tool exists: edit_page, set_tag_views; an embed of the tag's view",
  "ask-ai": "UI only: opens the assistant panel; an outside agent is the assistant",
  "continue-ai": "UI only: opens the assistant panel; an outside agent is the assistant",
  "summarize-ai": "UI only: opens the assistant panel; an outside agent is the assistant",
  template: "tool exists: apply_template, list_templates",
  board: "tool exists: edit_page, create_board; an embed of the board",
  deck: "tool exists: edit_page, create_deck; an embed of the deck",
  "smart-block": "tool exists: smart_create, edit_page; an embed of the smart page",
  citation: "tool exists: edit_page, list_references; [@key] in the text",
  "smart-page": "tool exists: set_note_meta; layout sections",
  "ask-block": "UI only: asks a model for a block; an outside agent makes one with widget",
  counter: WIDGET,
  progress: WIDGET,
  clock: WIDGET,
  countdown: WIDGET,
  timer: WIDGET,
  habit: WIDGET,
  button: WIDGET,
  "task-list": WIDGET,
  "page-list": WIDGET,
  "live-number": WIDGET,
  chart: WIDGET,
  calculator: WIDGET,
  form: WIDGET,
  colour: "tool exists: edit_page; the same span the editor writes around the words",
};

/** Choices a plugin adds to the slash menu while it is on (not read from the menu, which has them only then). */
export const SLASH_PLUGINS: Readonly<Record<string, Parity>> = {
  diagram: "tool exists: edit_page, diagram_new; an embed of the diagram",
};

/** The page menu ("Page options"), by the row's label. */
export const PAGE_MENU: Readonly<Record<string, Parity>> = {
  "Read this page aloud": "UI only: the computer reads the words to the person",
  "Copy link": "UI only: copies [[Title]] to the clipboard; an agent writes the link in its text",
  "Always open in": "UI only: where a click opens a page",
  "Pages inside open in": "UI only: where a click opens a page",
  "New tab": "UI only: windows and tabs",
  "Split view": "UI only: windows and tabs",
  "Side peek": "UI only: windows and tabs",
  "Own window": "UI only: windows and tabs",
  Icon: "tool exists: set_note_meta",
  Cover: "tool exists: set_note_meta",
  Property: "tool exists: update_props",
  Tag: "tool exists: add_tags",
  "Sub-page": "tool exists: create_note, set_parent",
  Duplicate: "tool exists: duplicate_note",
  "Move to…": "tool exists: move_note",
  "Merge into…": "tool exists: edit_page, trash_note; its text goes to the other page, then it goes to the trash",
  "Save as template": "tool exists: create_template; waits for review",
  "Lock for agents": "UI only: a page is locked and unlocked by a person only",
  "Unlock for agents": "UI only: a page is locked and unlocked by a person only",
  "Hide from AI": "UI only: a person hides something from AI and shows it again; an agent is refused",
  "Show to AI": "UI only: a person hides something from AI and shows it again; an agent is refused",
  "Show to AI anyway": "UI only: a person hides something from AI and shows it again; an agent is refused",
  "Show Markdown file": "UI only: shows the file beside the page; read_note gives the text",
  "Hide Markdown file": "UI only: shows the file beside the page; read_note gives the text",
  "Sections layout": "tool exists: set_note_meta; layout sections",
  "Smart layout": "UI only: a person turns a page into a smart page; an agent makes one with smart_create after the person says yes",
  "Turn into smart page…": "UI only: a person turns an existing page into a smart page; an agent makes one with smart_create",
  "Edit code": "tool exists: smart_edit, smart_write_file",
  "Back to a normal page": "tool exists: set_note_meta; layout left out",
  "Save as smart template": "gap: keeping a smart page as a starter for new ones",
  "Export as HTML file": "UI only: writes a file outside the vault for the person",
  "Focus mode": "UI only: hides the chrome",
  "Fold all sections": "UI only: the way the page is shown",
  "Unfold all sections": "UI only: the way the page is shown",
  "Fold properties": "UI only: the way the page is shown",
  "Unfold properties": "UI only: the way the page is shown",
  "Tint what agents wrote": "UI only: the way the page is shown",
  "Mind map from this page": "tool exists: create_board, board_edit, connect; the map is built by hand",
  "Open mind map": "tool exists: read_board",
  "Present this page": "UI only: starts the show",
  "Turn sections into a deck": "tool exists: deck_from_note",
  "Copy as Markdown": "UI only: the clipboard; read_note gives the text",
  "Export…": "UI only: makes a file for the person",
  "Export project…": "UI only: makes a file for the person",
  "Print or save as PDF": "UI only: makes a file for the person",
  "Show in folder": "UI only: opens the file manager",
  "Template for new pages…": "tool exists: update_props; the project page's page_template",
  "Change the template for new pages…": "tool exists: update_props; the project page's page_template",
  "New pages start blank": "tool exists: update_props; the project page's page_template",
  "Save as a setup…": "tool exists: save_project_setup; waits for review",
  "Use the vault's choice": "tool exists: request_smart_pages; the person decides",
  "On in this project": "tool exists: request_smart_pages; the person decides",
  "Off in this project": "UI only: switching smart pages on or off is the person's choice",
  "Tidy this project…": "tool exists: organise_project; without changes it answers what the rules found",
  "Organise with AI…": "tool exists: organise_project; the plan always waits for the person",
  "Hide project home": "UI only: the way the project is shown",
  "Show project home": "UI only: the way the project is shown",
  "Use as an AI skill": "UI only: a person chooses which pages their agents follow",
  "Stop using as a skill": "UI only: a person chooses which pages their agents follow",
  "Write this page as a talk": "tool exists: set_note_meta; layout talk",
  "Show as a plain page": "tool exists: set_note_meta; layout without a value",
  "Make a talk from pages…": "tool exists: deck_from_note; its `notes`",
  "Publish to the web…": "UI only: what others may see is the person's choice",
  "Published on the web…": "UI only: what others may see is the person's choice",
  "Ask AI about this page": "UI only: opens the assistant panel",
  "Move to Trash": "tool exists: trash_note; a whole project waits for review",
};

/** Rows plugins add to the page menu while they are on (not read from the menu). */
export const PAGE_MENU_PLUGINS: Readonly<Record<string, Parity>> = {
  "Send to LaTeX": "tool exists: latex_send_page",
};

/** The page's palette commands (`workspace/overlays/page-commands.ts`), by id. */
export const PAGE_COMMANDS: Readonly<Record<string, Parity>> = {
  "read-aloud": "UI only: the computer reads the words to the person",
  "read-page-aloud": "UI only: the computer reads the words to the person",
  "trash-page": "tool exists: trash_note",
  "rename-page": "tool exists: rename_note",
  "add-icon": "tool exists: set_note_meta",
  "add-cover": "tool exists: set_note_meta",
  "add-property": "tool exists: update_props",
  "add-tag": "tool exists: add_tags",
  "add-sub-page": "tool exists: create_note, set_parent",
  "page-skill": "UI only: a person chooses which pages their agents follow",
  "lock-page": "UI only: a page is locked and unlocked by a person only",
  "hide-from-ai": "UI only: a person hides something from AI and shows it again; an agent is refused",
  "favourite-page": "UI only: a favourite is kept on this computer",
  "copy-link": "UI only: the clipboard",
  "copy-markdown": "UI only: the clipboard; read_note gives the text",
  "reveal-page": "UI only: opens the file manager",
  "pin-tab": "UI only: tabs and windows",
  "new-project": "tool exists: create_project",
  "present-page": "UI only: starts the show",
  "smart-layout": "tool exists: set_note_meta; layout sections",
  "smart-page-layout": "UI only: a person turns a page into a smart page",
  "smart-page-flip": "UI only: which side of a smart page is shown",
  "smart-page-history": "tool exists: get_history",
  publish: "UI only: what others may see is the person's choice",
  "sections-deck": "tool exists: deck_from_note",
  "talk-page": "tool exists: set_note_meta; layout talk",
  "project-tidy": "tool exists: organise_project; without changes it answers what the rules found",
  "project-organise": "tool exists: organise_project; the plan always waits for the person",
  "project-talk": "tool exists: deck_from_note; its `notes`",
  "peek-page": "UI only: windows and tabs",
  "open-link": "UI only: follows a link; an agent reads the page it names with read_note",
  "save-template": "tool exists: create_template; waits for review",
  "merge-page": "tool exists: edit_page, trash_note; its text goes to the other page, then it goes to the trash",
  "page-mind-map": "tool exists: create_board, board_edit, connect",
  "ask-page": "UI only: opens the assistant panel",
  "ai-panel": "UI only: opens a panel beside the page; the assistant there uses the same tools",
  "page-opens": "UI only: where a click opens a page",
  "project-home": "UI only: the way the project is shown",
  "project-template": "tool exists: update_props; the project page's page_template",
  "project-smart-vault": "tool exists: request_smart_pages; the person decides",
  "project-smart-on": "tool exists: request_smart_pages; the person decides",
  "project-smart-off": "UI only: switching smart pages on or off is the person's choice",
  "fold-properties": "UI only: the way the page is shown",
  "unfold-properties": "UI only: the way the page is shown",
  "fold-properties-all": "UI only: the way the page is shown",
  "agent-tint": "UI only: the way the page is shown",
  "page-comments": "tool exists: add_comment, list_comments, resolve_comment",
  "comment-here": "tool exists: add_comment; its quote points at the words",
  "next-comment": "UI only: goes to a place in the page",
  "prev-comment": "UI only: goes to a place in the page",
  "highlight-selection": "UI only: a person's own reading mark on a page kept from the web; add_comment with a quote points at words",
  "open-highlight": "UI only: opens a popup on the page",
};

/** The block menu and the bar over a selected text (`menus/block-menu.ts`, `menus/toolbar.ts`), by label. */
export const BLOCK_MENU: Readonly<Record<string, Parity>> = {
  "Read aloud": "UI only: the computer reads the words to the person",
  "Animate this": "tool exists: animation, edit_page",
  "Turn into": EDIT,
  Page: "tool exists: edit_page, create_note; the blocks go to a page of their own",
  "Move to page…": "tool exists: edit_page; the text goes to the other page",
  Colour: "tool exists: edit_page; the same span the editor writes around the words",
  Highlight: "tool exists: edit_page; ==words== around the words",
  "Inline code": EDIT,
  Link: EDIT,
  "Group into toggle": "tool exists: edit_page; the toggle step",
  "Turn into columns": "tool exists: edit_page; the wrap_columns step",
  Columns: "UI only: opens the entries for the columns a block is in",
  "Add a column": EDIT,
  "Equal widths": EDIT,
  "Turn back into plain blocks": EDIT,
  Duplicate: "tool exists: edit_page; insert a copy of the block's text after it",
  "Put in a view": "tool exists: edit_page; the links between two view comments",
  "Turn into a list of links": "tool exists: edit_page; the delete step on the two view comments",
  Delete: "tool exists: edit_page; the delete step (the page can be put back from its history)",
  "Copy link to this location": "UI only: the clipboard",
  "Copy link to this block": "UI only: the clipboard; an agent writes `^name` after the block with edit_page",
  "Block menu": "UI only: the name of the menu",
  Underline: EDIT,
  "Ask AI": "UI only: opens the assistant panel",
  Comment: "tool exists: add_comment; its quote points at the words",
  Explain: "UI only: opens the assistant panel",
  "Add to chat": "UI only: the assistant panel; get_selection tells an agent what is selected",
};

/** What the page's header and its properties let a person change. Written by hand: there is no list in the code to read. */
export const HEADER: Readonly<Record<string, Parity>> = {
  title: "tool exists: rename_note",
  "icon, cover, font, width, text size": "tool exists: set_note_meta",
  tags: "tool exists: add_tags, remove_tags",
  "properties (add, change, remove)": "tool exists: update_props",
  "property types and a tag's views": "tool exists: update_tag_schema, set_tag_views",
  "sub-pages and their order": "tool exists: set_parent, reorder_children",
  "project status and next action": "tool exists: set_project_state",
  "comments on words or a section": "tool exists: add_comment, resolve_comment",
  "to-dos": "tool exists: set_task, list_tasks",
  "the page's history": "tool exists: get_history, undo_session",
  "a day of the journal": "tool exists: journal_day, journal_append",
  "lock": "UI only: a page is locked and unlocked by a person only",
};

/** The whiteboard's selection bar (`BarAction`) and tools (`Tool`), by name. */
export const BOARD: Readonly<Record<string, Parity>> = {
  colour: "tool exists: board_edit; the restyle step",
  size: "tool exists: board_edit; the card_size step",
  open: "UI only: opens the note",
  fold: "tool exists: board_edit; the collapse step",
  ungroup: "tool exists: board_edit; the remove step takes a section off and its cards stay",
  align: "tool exists: board_edit; the align, distribute and arrange steps",
  group: "tool exists: group_on_board",
  note: "tool exists: create_note, add_to_board; the remove step takes the sticky off",
  remove: "tool exists: board_edit; the remove step (many at once wait for review)",
  more: "UI only: opens a menu of the same actions",
  select: "UI only: the pointer tool",
  hand: "UI only: the pointer tool",
  draw: "UI only: a stroke drawn by hand; an agent draws with shapes, arrows and stickies",
  erase: "UI only: rubs out strokes; the remove step takes a node off",
  connect: "tool exists: connect",
  shape: "tool exists: board_edit; the add_shape step",
};

/** The board commands (`boards/commands.ts`), by id. */
export const BOARD_COMMANDS: Readonly<Record<string, Parity>> = {
  "board-focus": "UI only: hides the chrome",
  "board-present": "UI only: starts the show",
  "board-rename": "tool exists: rename_board",
  "board-duplicate": "tool exists: duplicate_board",
  "board-connect": "tool exists: connect",
  "board-outline": "UI only: the clipboard; read_board gives the nodes",
  "board-minimap": "UI only: the way the board is shown",
  "board-double-click": "UI only: a preference",
};

/** A value that says what it must (see the top of this file). */
export const SHAPE = /^(tool exists: [a-z_]+(, [a-z_]+)*(; .+)?|UI only: .{12,}|gap: .{12,})$/;

/** The tool names a value lists. */
export function toolsOf(value: Parity): string[] {
  const match = /^tool exists: ([^;]+)/.exec(value);
  return match ? match[1]!.split(", ") : [];
}
