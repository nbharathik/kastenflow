import type { Element, Text } from "@kasten-slides/wasm";
import { type JSX, useEffect, useMemo, useRef, useState } from "react";

import { Upright } from "../../render/elements/Upright.tsx";
import { frameStyle } from "../../render/frame.ts";
import { textRect } from "../../render/index.ts";
import { DEFAULT_INSETS } from "../../text/metrics.ts";
import { type FormatState, TextEditor, type TextEditorHandle } from "../../text/index.ts";
import { boxOf, placeholderOf } from "../../theme/index.ts";
import { pasteContents } from "../clipboard/paste.ts";
import { tooLong } from "../clipboard/too-long.ts";
import { isUntouched, spendFresh } from "../quick-add/fresh.ts";
import { findElement } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import { useSlash } from "../slash/useSlash.tsx";
import { linkActions } from "../text-ui/link-actions.ts";
import { LinkPopover } from "../text-ui/LinkPopover.tsx";
import { useOpenWords } from "../text-ui/open-words.ts";
import "../text-ui/text-ui.css";
import type { EditorUi } from "../ui-state.ts";
import type { Anchor } from "../ui/Popover.tsx";
import { useEditor } from "../useEditor.ts";
import { isEmptyPlaceholder } from "./empty.ts";
import { pastedOut } from "./paste-out.ts";
import { isCodeText, slotProps } from "./slot-keys.ts";

/** A box with nothing typed in it yet: a shape that had no words, or a connector without a label. */
const NO_WORDS: Text = { paragraphs: [{ runs: [{ t: "" }] }] };

const wordsOf = (element: Element): Text | null | undefined => {
  if (element.type === "text") return element.text;
  if (element.type === "shape") return element.text;
  return undefined;
};

const isEmptyText = (text: Text | undefined): boolean => text?.paragraphs.every((paragraph) => paragraph.runs.every((run) => run.t.trim() === "" && !run.field)) ?? false;

/** The link card beside the caret: asked for with Mod-K, or shown where the caret is in a link. */
interface LinkCard {
  mode: "edit" | "card";
  href: string | null;
  anchor: Anchor;
  hasSelection: boolean;
}

/**
 * The open text box, edited in place over the slide: in the same box, with the
 * same padding, alignment and turn as the drawing under it, so nothing moves
 * when editing starts. What is typed goes into the deck whenever the typing
 * rests and when editing ends, all of it as one step of undo; the keys of undo
 * meanwhile are the text editor's, which has its own. A box that resizes to fit
 * its words grows and shrinks as they are typed, and is as tall as they are in
 * the deck once they are written. A layer is made for each box.
 */
export function TextLayer({ session, ui, id }: { session: EditorSession; ui: EditorUi; id: string }): JSX.Element | null {
  const state = useEditor(session);
  const handle = useRef<TextEditorHandle>(null);
  // The slide the words belong to: editing can end because the person went to another slide.
  const home = useRef(session.slide.id).current;
  // How tall the words are as they are typed (a box that resizes to fit them), and the height it had.
  const [natural, setNatural] = useState<number | null>(null);
  const grown = useRef<{ natural: number | null; height: number }>({ natural: null, height: 0 });
  const plain = useRef(false);
  const [link, setLink] = useState<LinkCard | null>(null);

  const typing = useOpenWords(session, {
    slide: home,
    held() {
      const found = findElement(session.state.deck.slides.find((slide) => slide.id === home)?.elements ?? [], id);
      return found ? (wordsOf(found) ?? NO_WORDS) : null;
    },
    put(text, join) {
      session.elements.setText(id, text, home, join);
      const { natural: needed, height } = grown.current;
      // A box that resizes to fit its words is as tall as they are when they are written, in the same step.
      if (text.fit === "resize" && needed !== null && Math.abs(needed - height) > 0.5) session.elements.setHeight(id, Math.ceil(needed), home, true);
    },
    // The first words typed into a box made just now are one step of undo with the box.
    fresh: () => isUntouched(session, id, home),
    composing: () => handle.current?.composing() ?? false,
  });

  // A box made just now and left empty stays on the slide.
  useEffect(() => () => spendFresh(session, id), [session, id]);

  // The commands (bold, size, colour, link) reach the box through the window's state.
  useEffect(() => {
    const current = handle.current;
    if (current) ui.setText(current);
    return () => ui.setText(null);
  }, [ui, id]);

  // Where the caret goes as the box opens: where the click that opened it was, else at the end of the words. Read once for each box.
  const from = useMemo(() => session.state.editFrom, [session, id]);
  const element = findElement(session.slide.elements, id);
  const slash = useSlash({ session, ui, id, handle, words: typing, place: element && isCodeText(session, element) ? "code" : "words" });
  const theme = state.deck.theme;
  const layout = session.slide.layout;
  const box = useMemo(() => (element ? boxOf(theme, layout, element) : null), [element, theme, layout]);
  if (!element || !box || (element.type !== "text" && element.type !== "shape")) return null;

  const slot = placeholderOf(theme, layout, element);
  const words = wordsOf(element) ?? NO_WORDS;
  // A box that resizes to fit its words is as tall as they are while they are typed.
  const height = element.type === "text" && natural !== null && words.fit === "resize" ? Math.max(natural, 1) : box.h;
  grown.current = { natural: element.type === "text" ? natural : null, height: box.h };
  const area = element.type === "shape" ? textRect(element.shape, box.w, box.h, element.style?.radius) : { x: 0, y: 0, w: box.w, h: height };
  const valign = words.valign ?? slot?.valign ?? (element.type === "shape" ? "middle" : "top");
  const open = (mode: LinkCard["mode"], href: string | null): void => {
    const where = handle.current?.caretRect();
    if (!where) return;
    setLink({ mode, href, anchor: where, hasSelection: (handle.current?.selectedText() ?? "") !== "" });
  };
  const noticed = (format: FormatState): void => {
    // A caret that comes to rest in a link shows where it goes; one that leaves it, or the words changing, takes the card away.
    const inLink = typeof format.link === "string" && (handle.current?.selectedText() ?? "") === "";
    if (inLink) {
      if (!link || link.mode === "card") open("card", format.link as string);
    } else if (link?.mode === "card") setLink(null);
  };

  return (
    <div
      className={`ks-text-layer${height !== box.h ? " is-resizing" : ""}`}
      style={frameStyle({ ...box, h: height }, element, 1)}
      data-editing={id}
      onKeyDownCapture={(event) => {
        // Ctrl+Shift+V is for the words alone, whatever they look like.
        plain.current = event.shiftKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v";
        slash.onKeyDownCapture(event);
      }}
      // The caret may have been taken away from the "/", or back to it.
      onKeyUp={(event) => !["ArrowUp", "ArrowDown", "Escape"].includes(event.key) && slash.look()}
      onMouseUp={slash.look}
      // Before the box takes it.
      onPasteCapture={(event) => {
        const out = plain.current || isCodeText(session, element) ? null : pastedOut(event.clipboardData, isEmptyText(handle.current?.getText()));
        plain.current = false;
        if (!out && !tooLong(session, event.clipboardData.getData("text/plain"))) return;
        event.preventDefault();
        event.stopPropagation();
        if (!out) return;
        typing.leave();
        session.stopEditing();
        // An empty slot is the place it was pasted in; words keep their box, and it goes beside them.
        const left = findElement(session.slide.elements, id);
        session.select(isEmptyPlaceholder(left) ? [id] : []);
        void pasteContents({ session, ui }, out, { at: null });
      }}
    >
      <div style={{ position: "absolute", left: area.x, top: area.y, width: area.w, height: area.h }}>
        <Upright flipH={element.flipH} flipV={element.flipV}>
          <TextEditor
            handleRef={handle}
            theme={theme}
            text={typing.waiting ?? words}
            replayed={state.settle === "undo" || state.settle === "redo"}
            baseStyle={slot?.style ?? "body"}
            width={area.w}
            height={area.h}
            insets={words.insets ?? DEFAULT_INSETS}
            valign={valign}
            defaultList={element.type === "text" ? (slot?.list ?? null) : null}
            autoFocus={from ?? "end"}
            onChange={(text) => {
              typing.type(text);
              if (link?.mode === "card") setLink(null);
              slash.look();
            }}
            onDone={() => {
              typing.write();
              session.stopEditing();
            }}
            onFormat={noticed}
            onNaturalHeight={(needed) => setNatural((now) => (now !== null && Math.abs(now - needed) < 0.5 ? now : needed))}
            onLinkRequest={(current) => open("edit", current)}
            {...slotProps(session, ui, element)}
          />
        </Upright>
      </div>
      {slash.list}
      {/* It draws itself over the page, and takes the editor's colours from where it stands here. */}
      {link && handle.current ? (
        <LinkPopover
          handle={handle.current}
          mode={link.mode}
          href={link.href}
          anchor={link.anchor}
          hasSelection={link.hasSelection}
          onClose={() => setLink(null)}
          onEdit={() => open("edit", link.href)}
          onMore={() => {
            setLink(null);
            ui.openDialog("link");
          }}
          actions={linkActions(session)}
        />
      ) : null}
    </div>
  );
}
