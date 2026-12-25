// Generated from slides-core by its tests. Do not edit.
import type { AcceptMarks } from "./AcceptMarks";
import type { Accepted } from "./Accepted";
import type { AcknowledgeSource } from "./AcknowledgeSource";
import type { Acknowledged } from "./Acknowledged";
import type { AddCitation } from "./AddCitation";
import type { AddDeckComment } from "./AddDeckComment";
import type { AddDiagram } from "./AddDiagram";
import type { AddElements } from "./AddElements";
import type { AddLayout } from "./AddLayout";
import type { AddMermaid } from "./AddMermaid";
import type { AddPageContents } from "./AddPageContents";
import type { AddPageSlides } from "./AddPageSlides";
import type { AddPart } from "./AddPart";
import type { AddSection } from "./AddSection";
import type { AddSlide } from "./AddSlide";
import type { AddSlides } from "./AddSlides";
import type { AddStoryboardSlides } from "./AddStoryboardSlides";
import type { AddedCitation } from "./AddedCitation";
import type { AddedComment } from "./AddedComment";
import type { AddedDiagram } from "./AddedDiagram";
import type { AddedElements } from "./AddedElements";
import type { AddedLayout } from "./AddedLayout";
import type { AddedMermaid } from "./AddedMermaid";
import type { AddedPageContents } from "./AddedPageContents";
import type { AddedPageSlides } from "./AddedPageSlides";
import type { AddedPart } from "./AddedPart";
import type { AddedReply } from "./AddedReply";
import type { AddedSlide } from "./AddedSlide";
import type { AddedSlides } from "./AddedSlides";
import type { AddedStoryboard } from "./AddedStoryboard";
import type { AlignElements } from "./AlignElements";
import type { ApplyTemplate } from "./ApplyTemplate";
import type { ApplyTheme } from "./ApplyTheme";
import type { BuildSteps } from "./BuildSteps";
import type { BuiltSteps } from "./BuiltSteps";
import type { ClearCells } from "./ClearCells";
import type { CollapseSlides } from "./CollapseSlides";
import type { Collapsed } from "./Collapsed";
import type { DeleteColumns } from "./DeleteColumns";
import type { DeleteElements } from "./DeleteElements";
import type { DeleteLayout } from "./DeleteLayout";
import type { DeleteRows } from "./DeleteRows";
import type { DeleteSlides } from "./DeleteSlides";
import type { DesignedLayout } from "./DesignedLayout";
import type { DistributeElements } from "./DistributeElements";
import type { DistributeTable } from "./DistributeTable";
import type { DuplicateElements } from "./DuplicateElements";
import type { DuplicateSlides } from "./DuplicateSlides";
import type { DuplicatedElements } from "./DuplicatedElements";
import type { DuplicatedSlides } from "./DuplicatedSlides";
import type { EditLayout } from "./EditLayout";
import type { EditTheme } from "./EditTheme";
import type { ExpandComposite } from "./ExpandComposite";
import type { ExpandedComposite } from "./ExpandedComposite";
import type { FormatParagraphs } from "./FormatParagraphs";
import type { GroupElements } from "./GroupElements";
import type { Grouped } from "./Grouped";
import type { GrowPart } from "./GrowPart";
import type { GrownPart } from "./GrownPart";
import type { ImportLayouts } from "./ImportLayouts";
import type { ImportedLayouts } from "./ImportedLayouts";
import type { InsertColumns } from "./InsertColumns";
import type { InsertRows } from "./InsertRows";
import type { MarkScript } from "./MarkScript";
import type { MergeCells } from "./MergeCells";
import type { MoveLayout } from "./MoveLayout";
import type { MoveSlides } from "./MoveSlides";
import type { PageSize } from "./PageSize";
import type { PasteElements } from "./PasteElements";
import type { PatchElements } from "./PatchElements";
import type { PutSlide } from "./PutSlide";
import type { RearrangeSlide } from "./RearrangeSlide";
import type { RearrangedSlide } from "./RearrangedSlide";
import type { RemoveSection } from "./RemoveSection";
import type { RenameSection } from "./RenameSection";
import type { ReorderElements } from "./ReorderElements";
import type { ReplaceAll } from "./ReplaceAll";
import type { ReplaceDeck } from "./ReplaceDeck";
import type { ReplacePicture } from "./ReplacePicture";
import type { Replaced } from "./Replaced";
import type { ReplyDeckComment } from "./ReplyDeckComment";
import type { ResetDone } from "./ResetDone";
import type { ResetSlides } from "./ResetSlides";
import type { ResizeColumn } from "./ResizeColumn";
import type { ResolveDeckComment } from "./ResolveDeckComment";
import type { SaveLayout } from "./SaveLayout";
import type { SavedLayout } from "./SavedLayout";
import type { SetBackground } from "./SetBackground";
import type { SetCellBorders } from "./SetCellBorders";
import type { SetCellFill } from "./SetCellFill";
import type { SetCells } from "./SetCells";
import type { SetDeckFonts } from "./SetDeckFonts";
import type { SetDeckLanguage } from "./SetDeckLanguage";
import type { SetDictionary } from "./SetDictionary";
import type { SetGuides } from "./SetGuides";
import type { SetHeaderFooter } from "./SetHeaderFooter";
import type { SetLayout } from "./SetLayout";
import type { SetLayoutDesign } from "./SetLayoutDesign";
import type { SetLayoutOutput } from "./SetLayoutOutput";
import type { SetLogo } from "./SetLogo";
import type { SetNotes } from "./SetNotes";
import type { SetPageSize } from "./SetPageSize";
import type { SetPresent } from "./SetPresent";
import type { SetRichText } from "./SetRichText";
import type { SetSlideAccess } from "./SetSlideAccess";
import type { SetSlideFlags } from "./SetSlideFlags";
import type { SetSlideSteps } from "./SetSlideSteps";
import type { SetStepFx } from "./SetStepFx";
import type { SetStepStates } from "./SetStepStates";
import type { SetTableStyle } from "./SetTableStyle";
import type { SetText } from "./SetText";
import type { SetTitle } from "./SetTitle";
import type { SetTransition } from "./SetTransition";
import type { SplitOutput } from "./SplitOutput";
import type { SplitSlide } from "./SplitSlide";
import type { TableSize } from "./TableSize";
import type { TransformElements } from "./TransformElements";
import type { UngroupElement } from "./UngroupElement";
import type { Ungrouped } from "./Ungrouped";
import type { UnmergeCells } from "./UnmergeCells";
import type { UpdateMermaid } from "./UpdateMermaid";
import type { UpdatePageContents } from "./UpdatePageContents";
import type { UpdateTalkSlides } from "./UpdateTalkSlides";
import type { UpdatedPageContents } from "./UpdatedPageContents";
import type { UpdatedTalkSlides } from "./UpdatedTalkSlides";

/** Each operation with the type of its input and of what it returns. */
export interface OpMap {
  set_title: { input: SetTitle; output: null };
  apply_theme: { input: ApplyTheme; output: null };
  edit_theme: { input: EditTheme; output: null };
  set_logo: { input: SetLogo; output: null };
  set_present: { input: SetPresent; output: null };
  set_page_size: { input: SetPageSize; output: PageSize };
  add_slide: { input: AddSlide; output: AddedSlide };
  add_slides: { input: AddSlides; output: AddedSlides };
  replace_deck: { input: ReplaceDeck; output: null };
  put_slide: { input: PutSlide; output: null };
  duplicate_slides: { input: DuplicateSlides; output: DuplicatedSlides };
  delete_slides: { input: DeleteSlides; output: null };
  move_slides: { input: MoveSlides; output: null };
  add_section: { input: AddSection; output: null };
  rename_section: { input: RenameSection; output: null };
  remove_section: { input: RemoveSection; output: null };
  set_slide_flags: { input: SetSlideFlags; output: null };
  set_transition: { input: SetTransition; output: null };
  set_slide_steps: { input: SetSlideSteps; output: null };
  set_step_states: { input: SetStepStates; output: null };
  set_step_fx: { input: SetStepFx; output: null };
  build_steps: { input: BuildSteps; output: BuiltSteps };
  collapse_slides: { input: CollapseSlides; output: Collapsed };
  set_layout: { input: SetLayout; output: SetLayoutOutput };
  add_layout: { input: AddLayout; output: AddedLayout };
  save_layout: { input: SaveLayout; output: SavedLayout };
  edit_layout: { input: EditLayout; output: null };
  set_layout_design: { input: SetLayoutDesign; output: DesignedLayout };
  delete_layout: { input: DeleteLayout; output: null };
  move_layout: { input: MoveLayout; output: null };
  import_layouts: { input: ImportLayouts; output: ImportedLayouts };
  reset_slides: { input: ResetSlides; output: ResetDone };
  apply_template: { input: ApplyTemplate; output: null };
  set_notes: { input: SetNotes; output: null };
  set_background: { input: SetBackground; output: null };
  add_elements: { input: AddElements; output: AddedElements };
  add_part: { input: AddPart; output: AddedPart };
  grow_part: { input: GrowPart; output: GrownPart };
  rearrange_slide: { input: RearrangeSlide; output: RearrangedSlide };
  split_slide: { input: SplitSlide; output: SplitOutput };
  add_diagram: { input: AddDiagram; output: AddedDiagram };
  add_mermaid: { input: AddMermaid; output: AddedMermaid };
  update_mermaid: { input: UpdateMermaid; output: AddedMermaid };
  add_citation: { input: AddCitation; output: AddedCitation };
  add_page_contents: { input: AddPageContents; output: AddedPageContents };
  update_page_contents: { input: UpdatePageContents; output: UpdatedPageContents };
  add_page_slides: { input: AddPageSlides; output: AddedPageSlides };
  add_storyboard_slides: { input: AddStoryboardSlides; output: AddedStoryboard };
  acknowledge_source: { input: AcknowledgeSource; output: Acknowledged };
  update_talk_slides: { input: UpdateTalkSlides; output: UpdatedTalkSlides };
  patch_elements: { input: PatchElements; output: null };
  transform_elements: { input: TransformElements; output: null };
  delete_elements: { input: DeleteElements; output: null };
  reorder_elements: { input: ReorderElements; output: null };
  group_elements: { input: GroupElements; output: Grouped };
  ungroup_element: { input: UngroupElement; output: Ungrouped };
  expand_composite: { input: ExpandComposite; output: ExpandedComposite };
  duplicate_elements: { input: DuplicateElements; output: DuplicatedElements };
  paste_elements: { input: PasteElements; output: DuplicatedElements };
  align_elements: { input: AlignElements; output: null };
  distribute_elements: { input: DistributeElements; output: null };
  set_text: { input: SetText; output: null };
  set_rich_text: { input: SetRichText; output: null };
  format_paragraphs: { input: FormatParagraphs; output: null };
  set_cells: { input: SetCells; output: TableSize };
  clear_cells: { input: ClearCells; output: null };
  insert_rows: { input: InsertRows; output: null };
  delete_rows: { input: DeleteRows; output: null };
  insert_columns: { input: InsertColumns; output: null };
  delete_columns: { input: DeleteColumns; output: null };
  merge_cells: { input: MergeCells; output: null };
  unmerge_cells: { input: UnmergeCells; output: null };
  set_cell_fill: { input: SetCellFill; output: null };
  set_table_style: { input: SetTableStyle; output: null };
  set_cell_borders: { input: SetCellBorders; output: null };
  distribute_table: { input: DistributeTable; output: null };
  resize_table_column: { input: ResizeColumn; output: null };
  set_header_footer: { input: SetHeaderFooter; output: null };
  set_guides: { input: SetGuides; output: null };
  set_dictionary: { input: SetDictionary; output: null };
  set_deck_fonts: { input: SetDeckFonts; output: null };
  set_deck_language: { input: SetDeckLanguage; output: null };
  replace_picture: { input: ReplacePicture; output: null };
  replace_all: { input: ReplaceAll; output: Replaced };
  accept_marks: { input: AcceptMarks; output: Accepted };
  mark_script: { input: MarkScript; output: null };
  add_deck_comment: { input: AddDeckComment; output: AddedComment };
  reply_deck_comment: { input: ReplyDeckComment; output: AddedReply };
  resolve_deck_comment: { input: ResolveDeckComment; output: null };
  set_slide_access: { input: SetSlideAccess; output: null };
}

export type OpName = keyof OpMap;

export const OP_NAMES = [
  "set_title",
  "apply_theme",
  "edit_theme",
  "set_logo",
  "set_present",
  "set_page_size",
  "add_slide",
  "add_slides",
  "replace_deck",
  "put_slide",
  "duplicate_slides",
  "delete_slides",
  "move_slides",
  "add_section",
  "rename_section",
  "remove_section",
  "set_slide_flags",
  "set_transition",
  "set_slide_steps",
  "set_step_states",
  "set_step_fx",
  "build_steps",
  "collapse_slides",
  "set_layout",
  "add_layout",
  "save_layout",
  "edit_layout",
  "set_layout_design",
  "delete_layout",
  "move_layout",
  "import_layouts",
  "reset_slides",
  "apply_template",
  "set_notes",
  "set_background",
  "add_elements",
  "add_part",
  "grow_part",
  "rearrange_slide",
  "split_slide",
  "add_diagram",
  "add_mermaid",
  "update_mermaid",
  "add_citation",
  "add_page_contents",
  "update_page_contents",
  "add_page_slides",
  "add_storyboard_slides",
  "acknowledge_source",
  "update_talk_slides",
  "patch_elements",
  "transform_elements",
  "delete_elements",
  "reorder_elements",
  "group_elements",
  "ungroup_element",
  "expand_composite",
  "duplicate_elements",
  "paste_elements",
  "align_elements",
  "distribute_elements",
  "set_text",
  "set_rich_text",
  "format_paragraphs",
  "set_cells",
  "clear_cells",
  "insert_rows",
  "delete_rows",
  "insert_columns",
  "delete_columns",
  "merge_cells",
  "unmerge_cells",
  "set_cell_fill",
  "set_table_style",
  "set_cell_borders",
  "distribute_table",
  "resize_table_column",
  "set_header_footer",
  "set_guides",
  "set_dictionary",
  "set_deck_fonts",
  "set_deck_language",
  "replace_picture",
  "replace_all",
  "accept_marks",
  "mark_script",
  "add_deck_comment",
  "reply_deck_comment",
  "resolve_deck_comment",
  "set_slide_access",
] as const;
