// What undo and redo are called. The engine names a step by its operation
// (`transform_elements`); a person is told "Move elements".

const NAMES: Readonly<Record<string, string>> = {
  set_title: "Rename deck",
  apply_theme: "Change theme",
  edit_theme: "Edit theme",
  set_logo: "Change logo",
  add_slide: "Add slide",
  duplicate_slides: "Duplicate slides",
  delete_slides: "Delete slides",
  move_slides: "Move slides",
  set_slide_flags: "Change slide",
  set_layout: "Change layout",
  set_notes: "Edit notes",
  set_background: "Change background",
  split_slide: "Split slide",
  rearrange_slide: "Change the slide’s look",
  add_part: "Add ready-made part",
  grow_part: "Change the items of a part",
  update_talk_slides: "Update from the page",
  add_elements: "Add elements",
  patch_elements: "Change elements",
  transform_elements: "Move elements",
  delete_elements: "Delete elements",
  reorder_elements: "Change order",
  group_elements: "Group",
  ungroup_element: "Ungroup",
  duplicate_elements: "Duplicate elements",
  paste_elements: "Paste",
  align_elements: "Align",
  distribute_elements: "Distribute",
  set_text: "Edit text",
  set_rich_text: "Format text",
  set_cells: "Edit cells",
  clear_cells: "Clear cells",
  insert_rows: "Insert rows",
  delete_rows: "Delete rows",
  insert_columns: "Insert columns",
  delete_columns: "Delete columns",
  merge_cells: "Merge cells",
  unmerge_cells: "Unmerge cells",
  set_cell_fill: "Fill cells",
  set_table_style: "Change table style",
  set_cell_borders: "Change borders",
  distribute_table: "Make even",
  resize_table_column: "Resize column",
  set_header_footer: "Change header and footer",
  set_guides: "Change guides",
  set_dictionary: "Change the deck’s dictionary",
  set_deck_fonts: "Change the deck’s fonts",
  set_deck_language: "Change the deck’s language",
  add_mermaid: "Add Mermaid diagram",
  update_mermaid: "Change Mermaid diagram",
  replace_picture: "Replace picture",
  replace_all: "Replace text",
  // Slides that were pasted, dragged in with Alt, or imported: they were all added.
  add_slides: "Add slides",
  put_slide: "Put a slide back",
  take_in: "Change made outside",
  replace_deck: "Replace the deck",
  "replace_deck, collapse_slides": "Import slides",
  collapse_slides: "Collapse slides",
  add_deck_comment: "Add comment",
  reply_deck_comment: "Answer comment",
  resolve_deck_comment: "Resolve comment",
  set_slide_access: "Change accessibility",
  set_present: "Change how the deck is shown",
  set_page_size: "Change slide size",
  add_section: "Add section",
  rename_section: "Rename section",
  remove_section: "Remove section",
  set_transition: "Change transition",
  set_slide_steps: "Change steps",
  set_step_states: "Change steps",
  set_step_fx: "Change step effect",
  build_steps: "Make steps",
  add_layout: "Add layout",
  save_layout: "Save layout",
  edit_layout: "Edit layout",
  set_layout_design: "Edit layout",
  delete_layout: "Delete layout",
  move_layout: "Move layout",
  import_layouts: "Add layouts",
  "import_layouts, set_layout": "Change layout",
  reset_slides: "Reset to layout",
  apply_template: "Apply template",
  add_diagram: "Add diagram",
  add_citation: "Add citation",
  add_page_contents: "Add from a page",
  update_page_contents: "Update from the page",
  add_page_slides: "Add slides from a page",
  add_storyboard_slides: "Add slides from a page",
  acknowledge_source: "Keep slides as they are",
  expand_composite: "Ungroup to shapes",
  format_paragraphs: "Format text",
  accept_marks: "Accept changes",
  mark_script: "Run script",
};

/** A step of history in words: "Move elements"; undefined when there is no step. */
export function stepName(operation: string | undefined): string | undefined {
  if (!operation) return undefined;
  // Steps made of several operations are named for the first (an import is `add_slides, collapse_slides`).
  const first = operation.split(", ")[0] ?? "";
  const known = NAMES[operation] ?? NAMES[first];
  if (known) return known;
  // Not one of ours: a name that is already words stays as it is.
  if (/[A-Z ]/.test(first)) return operation;
  const words = first.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "Undo Move elements", or just "Undo" when there is nothing to name. */
export function historyLabel(verb: "Undo" | "Redo", operation: string | undefined): string {
  const name = stepName(operation);
  return name ? `${verb} ${name}` : verb;
}
