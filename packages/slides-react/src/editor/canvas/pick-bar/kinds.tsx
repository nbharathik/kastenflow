// What the small bar holds for each kind of thing that is picked: the few controls used most on it. Everything else is in the format
// options, which the menu at the end of the bar opens.

import type { Arrow, Element } from "@kasten-slides/wasm";
import type { JSX, ReactNode } from "react";

import { isAnimation } from "../../../animation/use.ts";
import { cropMode } from "../../aids/crop-mode.ts";
import { type CommandContext, textFormat } from "../../commands/index.ts";
import { croppable } from "../../commands/crop.ts";
import { isCompositeType } from "../../composite-kinds.ts";
import { requestFieldFocus } from "../../field-focus.ts";
import { choosePicture, isPictureSlot } from "../../gallery/choose.ts";
import { type Row, SEPARATOR, commandItem, groups, plainItem } from "../../menus/build.ts";
import { contextItems } from "../../menus/context-items.ts";
import { DropMenu } from "../../menus/DropMenu.tsx";
import { alignHorizontalItems, alignVerticalItems, distributeItems, orderItems, togetherItems } from "../../menus/items-arrange.ts";
import { ArrowPreview, WeightPreview } from "../../menus/previews.tsx";
import { useDropdown } from "../../menus/useDropdown.ts";
import { chooseImage } from "../../panels/format/background.ts";
import { type Of, agree, only, textOf } from "../../panels/format/values.ts";
import { patchEach, strokePatch, styleEach } from "../../panels/format/write.ts";
import type { EditorSession } from "../../session/session.ts";
import { changeFills, fillCells } from "../../table/fill.ts";
import { ColorButton } from "../../toolbar/ColorButton.tsx";
import { FontSize } from "../../toolbar/FontSize.tsx";
import { CommandButton, MenuButton, ToolButton } from "../../toolbar/ToolButton.tsx";
import { useTextView } from "../../toolbar/useTextView.ts";
import type { EditorUi } from "../../ui-state.ts";
import { Divider, TextButton } from "../../ui/Button.tsx";
import type { MenuItem } from "../../ui/Menu.tsx";

interface Picked {
  session: EditorSession;
  ui: EditorUi;
  elements: readonly Element[];
}

interface Asked extends Picked {
  /** A text box or a cell is open, with words selected in it. */
  writing: boolean;
  /** The picked picture is being cropped. */
  cropping: boolean;
}

/** The name of the bar and what is in it. */
export interface Bar {
  label: string;
  tools: ReactNode;
}

const WEIGHTS = [1, 2, 3, 4, 6, 8];

/** The menu at the end of every bar: what a right click on the thing offers, the format options among it. */
function More({ session, ui, kind = "element" }: Picked & { kind?: "element" | "cells" }): JSX.Element {
  const dd = useDropdown();
  const ctx = { session, ui };
  const items = (): MenuItem[] => (kind === "cells" ? contextItems("cells", ctx) : groups(contextItems("element", ctx), [commandItem("view.steps-panel", ctx, { label: "Animate", checked: null })]));
  return (
    <>
      <ToolButton icon="ellipsis" label="More" {...dd.trigger} />
      <DropMenu dd={dd} ui={ui} items={items} label="More" />
    </>
  );
}

function Order({ session, ui }: Picked): JSX.Element {
  return <MenuButton ui={ui} label="Order" icon="bring-to-front" items={() => orderItems({ session, ui })} />;
}

/** The size of the words, bold and their colour. */
function WordTools({ session, ui }: Picked): JSX.Element {
  const view = useTextView(session, ui);
  const { ctx, format, base } = view;
  const color = format.color === null ? base.color : format.color;
  return (
    <>
      <FontSize view={view} ui={ui} />
      <CommandButton id="text.bold" ctx={ctx} on={format.bold === true} />
      <ColorButton
        theme={session.deck.theme}
        icon="baseline"
        label="Text colour"
        value={color === "mixed" ? null : color}
        mixed={color === "mixed"}
        noneLabel="Automatic"
        onPick={(picked) => textFormat.setColor(ctx, picked)}
      />
    </>
  );
}

const IMPROVE = ["ai.rewrite", "ai.shorten", "ai.bullets", "ai.grammar"];

/** What the assistant can do with the words; only where there is one. */
function Improve({ ctx }: { ctx: CommandContext }): JSX.Element | null {
  if (!ctx.session.host.ai) return null;
  return <MenuButton ui={ctx.ui} label="Improve with the assistant" icon="sparkles" text="Improve" items={(): Row[] => IMPROVE.map((id) => commandItem(id, ctx))} />;
}

function TextTools(props: Picked & { writing: boolean }): JSX.Element {
  const ctx = { session: props.session, ui: props.ui };
  return (
    <>
      <WordTools {...props} />
      <Divider />
      {props.writing ? null : <Order {...props} />}
      <CommandButton id="text.link" ctx={ctx} label="Link" />
      <Improve ctx={ctx} />
      <More {...props} />
    </>
  );
}

/** The colour of the outline, of the line itself for a line. */
function StrokeColor({ session, elements, label, line }: Picked & { label: string; line?: boolean }): JSX.Element {
  const colour = agree(elements.map((element) => element.style?.stroke?.color ?? null), null);
  return (
    <ColorButton
      theme={session.deck.theme}
      icon="pen-line"
      label={label}
      value={colour === "mixed" ? null : colour}
      mixed={colour === "mixed"}
      noneLabel={line ? "Automatic" : "None"}
      onPick={(picked) => styleEach(session, elements, (element) => (picked === null ? (element.style?.stroke ? { stroke: null } : null) : strokePatch(element, { color: picked })))}
    />
  );
}

function ShapeTools(props: Picked): JSX.Element {
  const { session, elements } = props;
  const fill = agree(elements.map((element) => element.style?.fill?.color ?? null), null);
  const worded = elements.some((element) => textOf(element)?.paragraphs.some((paragraph) => paragraph.runs.some((run) => run.t !== "")));
  return (
    <>
      <ColorButton
        theme={session.deck.theme}
        icon="paint-bucket"
        label="Fill colour"
        value={fill === "mixed" ? null : fill}
        mixed={fill === "mixed"}
        noneLabel="Transparent"
        onPick={(color) => styleEach(session, elements, () => ({ fill: color === null ? null : { color } }))}
      />
      <StrokeColor {...props} label="Border colour" />
      {worded ? (
        <>
          <Divider />
          <WordTools {...props} />
        </>
      ) : null}
      <Divider />
      <Order {...props} />
      <CommandButton id="text.link" ctx={props} label="Link" />
      <More {...props} />
    </>
  );
}

/** Which ends of a line have a head, as one choice. A head of another kind, set in the format options, is kept where there is one. */
const ENDS = [
  { id: "none", label: "No arrowheads", start: false, end: false },
  { id: "end", label: "Arrow at the end", start: false, end: true },
  { id: "start", label: "Arrow at the start", start: true, end: false },
  { id: "both", label: "Arrows at both ends", start: true, end: true },
] as const;

function LineTools(props: Picked): JSX.Element {
  const { session, ui, elements } = props;
  const weight = agree(elements.map((element) => element.style?.stroke?.width ?? null), null);
  const ends = agree(elements.map((element) => ENDS.find((e) => e.start === Boolean(element.style?.startArrow) && e.end === Boolean(element.style?.endArrow))?.id ?? "none"), "none");
  const head = (now: Arrow | null | undefined, wanted: boolean) => (wanted ? (now ?? "triangle") : null);
  return (
    <>
      <StrokeColor {...props} label="Line colour" line />
      <MenuButton
        ui={ui}
        label="Line weight"
        items={() => WEIGHTS.map((w) => plainItem(`weight-${w}`, `${w} px`, () => styleEach(session, elements, (element) => strokePatch(element, { width: w })), { checked: weight === w, trailing: <WeightPreview width={w} /> }))}
      >
        <WeightPreview width={typeof weight === "number" ? weight : 2} scale={0.6} />
      </MenuButton>
      <MenuButton
        ui={ui}
        label="Arrowheads"
        items={() =>
          ENDS.map((choice) =>
            plainItem(
              `ends-${choice.id}`,
              choice.label,
              () => styleEach(session, elements, (element) => ({ startArrow: head(element.style?.startArrow, choice.start), endArrow: head(element.style?.endArrow, choice.end) })),
              { checked: ends === choice.id },
            ),
          )
        }
      >
        <ArrowPreview arrow={ends === "none" ? "none" : "triangle"} scale={0.6} />
      </MenuButton>
      <Divider />
      <Order {...props} />
      <More {...props} />
    </>
  );
}

function PictureTools({ picture, cropping, ...props }: Picked & { picture: Of<"image">; cropping: boolean }): JSX.Element {
  const { session, ui } = props;
  if (cropping) return <TextButton onClick={() => cropMode.set(null)}>Done</TextButton>;
  const empty = isPictureSlot(session, picture.id);
  const replace = () => {
    const slide = session.slide.id;
    void chooseImage(session).then((src) => src && session.aids.replacePicture(slide, picture.id, src));
  };
  const describeIt = () => {
    ui.openPanel("format");
    requestFieldFocus(ui, picture.id);
  };
  return (
    <>
      {empty ? (
        <ToolButton icon="image-plus" label="Choose a picture" text="Choose a picture" onClick={() => choosePicture(session, ui, picture.id)} />
      ) : (
        <>
          {isAnimation(picture) && session.host.animations ? <CommandButton id="animation.play" ctx={props} text="Play" /> : null}
          {croppable(session.state) ? <CommandButton id="edit.crop" ctx={props} text="Crop" /> : null}
          <ToolButton icon="replace" label="Replace picture" text="Replace" onClick={replace} />
          <ToolButton icon="captions" label={picture.alt ? "Description" : "Add a description"} text="Description" onClick={describeIt} />
          <Divider />
          <Order {...props} />
        </>
      )}
      <More {...props} />
    </>
  );
}

function TableTools({ table, ...props }: Picked & { table: Of<"table"> }): JSX.Element {
  const { session, ui } = props;
  const cells = session.state.cells?.table === table.id;
  const fill = agree(fillCells(session, table).map((laid) => laid.cell.fill?.color ?? null), null);
  const rows = (): MenuItem[] => ["table.insert-row-above", "table.insert-row-below", "table.delete-rows"].map((id) => commandItem(id, props));
  const columns = (): MenuItem[] => ["table.insert-column-left", "table.insert-column-right", "table.delete-columns"].map((id) => commandItem(id, props));
  return (
    <>
      {cells ? (
        <>
          <MenuButton ui={ui} label="Rows" text="Rows" items={rows} />
          <MenuButton ui={ui} label="Columns" text="Columns" items={columns} />
        </>
      ) : (
        <ToolButton icon="table" label="Header row" text="Header row" on={Boolean(table.headerRow)} onClick={() => patchEach(session, [table], () => ({ headerRow: !table.headerRow }))} />
      )}
      <Divider />
      <CommandButton id="text.bold" ctx={props} />
      <ColorButton
        theme={session.deck.theme}
        icon="paint-bucket"
        label={cells ? "Fill of the cells" : "Fill colour"}
        value={fill === "mixed" ? null : fill}
        mixed={fill === "mixed"}
        noneLabel="Transparent"
        onPick={(color) => changeFills(session, [table], (now) => (color === null ? null : { ...now, color }))}
      />
      {cells ? null : <Order {...props} />}
      <More {...props} kind={cells ? "cells" : "element"} />
    </>
  );
}

/** Code, a formula and the like are changed in the format options: Edit goes to the field for what they are made of. */
function CompositeTools({ element, ...props }: Picked & { element: Element }): JSX.Element {
  const edit = () => {
    props.ui.openPanel("format");
    requestFieldFocus(props.ui, element.id);
  };
  return (
    <>
      {/* A chart is its numbers: they open beside it. */}
      {element.type === "chart" ? <CommandButton id="chart.numbers" ctx={props} text="Edit" /> : <ToolButton icon="square-pen" label="Edit" text="Edit" onClick={edit} />}
      <Divider />
      <Order {...props} />
      <More {...props} />
    </>
  );
}

/** What can be done to several things at once. What puts them in order together is in the Align menu. */
function SeveralTools(props: Picked): JSX.Element {
  const { ui, elements } = props;
  return (
    <>
      <CommandButton id="arrange.group" ctx={props} text="Group" />
      {elements.some((element) => element.type === "group") ? <CommandButton id="arrange.ungroup" ctx={props} text="Ungroup" /> : null}
      <MenuButton
        ui={ui}
        label="Align"
        icon="align-center-vertical"
        items={() => [...alignHorizontalItems(props), SEPARATOR, ...alignVerticalItems(props), SEPARATOR, ...distributeItems(props), SEPARATOR, ...togetherItems(props)]}
      />
      <CommandButton id="arrange.tidy" ctx={props} text="Tidy up" />
      <Divider />
      <Order {...props} />
      <More {...props} />
    </>
  );
}

const isLine = (element: Element): boolean => element.type === "line" || element.type === "connector";

/** The bar for what is picked. */
export function barFor({ writing, cropping, ...props }: Asked): Bar | null {
  const { elements } = props;
  const first = elements[0];
  if (writing) return { label: "Selected words", tools: <TextTools {...props} writing /> };
  if (!first) return null;
  if (elements.every((element) => element.locked)) {
    return {
      label: "Locked",
      tools: (
        <>
          <CommandButton id="arrange.lock" ctx={props} label="Unlock" icon="lock-open" text="Unlock" />
          <More {...props} />
        </>
      ),
    };
  }
  if (elements.length > 1) return { label: "Arrange the selection", tools: <SeveralTools {...props} /> };
  if (first.type === "text") return { label: "Text box", tools: <TextTools {...props} writing={false} /> };
  if (first.type === "shape") return { label: "Shape", tools: <ShapeTools {...props} /> };
  if (isLine(first)) return { label: "Line", tools: <LineTools {...props} /> };
  const picture = only(elements, "image")[0];
  if (picture) return { label: "Picture", tools: <PictureTools {...props} picture={picture} cropping={cropping} /> };
  const table = only(elements, "table")[0];
  if (table) return { label: "Table", tools: <TableTools {...props} table={table} /> };
  if (first.type === "group") {
    return {
      label: "Group",
      tools: (
        <>
          <CommandButton id="arrange.ungroup" ctx={props} text="Ungroup" />
          <Divider />
          <Order {...props} />
          <More {...props} />
        </>
      ),
    };
  }
  if (isCompositeType(first.type)) return { label: "Selected", tools: <CompositeTools {...props} element={first} /> };
  return { label: "Selected", tools: <More {...props} /> };
}
