import "./title-date.css";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { longDay, shortDay } from "../../../lib/dates";
import { useNews } from "../../../lib/use-kept";
import { lineIconName } from "../../../ui/glyph";
import { Icon } from "../../../ui/Icon";
import { byKeyboard } from "../../../ui/last-input";
import { focusIsLost } from "../../../ui/place";
import { useTitleInSight } from "../../../shell/pane-bar";
import { composing } from "../editor/ui/ime";
import { CoverPicker } from "./CoverPicker";
import { coverBackground, randomCover } from "./covers";
import { EmojiPicker } from "./EmojiPicker";
import { iconGlyph, randomEmoji } from "./emoji";
import type { MetaKey, PageMeta } from "./page-meta";
import { atQuery, DateMenu, withoutAt } from "./title-date";
import type { Clip } from "./title-paste";

export interface PageHeaderProps {
  meta: PageMeta;
  /** Sets a frontmatter field; `null` removes it. */
  onChange: (key: MetaKey, value: string | null) => void;
  /** Enter in the title moves into the page, as in Notion. */
  onEnterBody: () => void;
  /** The title field lost focus or took Enter: time to commit a new title. */
  onTitleDone?: () => void;
  /** Takes a text pasted into the title that is more than a title (`whole`: nothing else would be in the field).
   * False when it is a title, which is pasted as usual. */
  onTitlePaste?: (clip: Clip, whole: boolean) => boolean;
  /** Journal days are named by their date. */
  titleReadOnly?: boolean;
  /** Puts the caret in the title, for a page just created. */
  autoFocusTitle?: boolean;
  /** Asked just before the title takes the focus for `autoFocusTitle`: false leaves it where it is. */
  mayFocusTitle?: (title: HTMLElement) => boolean;
  /** Offers to add a property, when the page shows none under its title. */
  onAddProperty?: () => void;
  /** Offers to add a tag, when the page shows none under its title. */
  onAddTag?: () => void;
  /** A page with nothing in it yet: what can be added to its top stands over the title. Later it is in the page's menu. */
  fresh?: boolean;
  /** What the page's menu asks for: an icon or a cover, as if it was added here. */
  asked?: "icon" | "cover" | null;
  onAsked?: () => void;
  /** Keeps a picture with the vault for a cover, and shows kept pictures. */
  files?: { save: (file: File) => Promise<string>; url: (src: string) => string };
  /** A quiet mark beside the title, such as "Hidden from AI". */
  mark?: ReactNode;
  /** The page's date (`YYYY-MM-DD`), shown as a chip beside the title. */
  date?: string | null;
  /** Typing `@` in the title offers dates; a pick sets the page's date, and
   * the chip's remove button clears it (null). Without it the title has no `@` menu. */
  onDate?: (day: string | null) => void;
  /** The day weeks start on, for dates such as "next week". */
  weekStart?: () => number;
  /** Whether wrong words are marked in the title, as they are in the text. */
  spellCheck?: boolean;
}

/** Notion's page header: cover, icon, and a big title, all from the frontmatter. */
export function PageHeader({ meta, onChange, onEnterBody, onTitleDone, onTitlePaste, titleReadOnly, autoFocusTitle, mayFocusTitle, onAddProperty, onAddTag, fresh, asked = null, onAsked, files, mark, date, onDate, weekStart, spellCheck = true }: PageHeaderProps) {
  const [picker, setPicker] = useState<"icon" | "cover" | null>(null);
  const background = coverBackground(meta.cover, files?.url);
  const iconButton = useRef<HTMLButtonElement>(null);
  const coverButton = useRef<HTMLButtonElement>(null);
  const titleRow = useRef<HTMLDivElement>(null);
  useTitleInSight(titleRow);
  const glyph = iconGlyph(meta.icon);
  // One of the app's line icons ("icon:project"), drawn; else the emoji.
  const line = lineIconName(glyph);
  // A button that goes as it is pressed hands the focus to the one that takes its place.
  const header = useRef<HTMLElement>(null);
  const next = useRef<{ to: string; picks?: "icon" | "cover" } | null>(null);
  useLayoutEffect(() => {
    if (!next.current) return;
    const { to, picks } = next.current;
    const button = header.current?.querySelector<HTMLElement>(`[aria-label="${to}"]`);
    // What was added is not here yet.
    if (picks && !button) return;
    next.current = null;
    if (button) button.focus({ preventScroll: true });
    // Taken away with a key from a page that offers no other: the keyboard stays at the top of the page.
    else if (focusIsLost() && byKeyboard()) header.current?.querySelector<HTMLElement>(".kasten-page-title")?.focus({ preventScroll: true });
    if (picks) setPicker(picks);
  });
  // Something is there at once, with the others to choose from beside it.
  const add = (key: "icon" | "cover") => {
    if (key === "icon" ? glyph : background) return setPicker(key);
    next.current = { to: `Change ${key}`, picks: key };
    onChange(key, key === "icon" ? randomEmoji() : randomCover());
  };
  const remove = (key: "icon" | "cover") => {
    next.current = { to: `Add ${key}` };
    onChange(key, null);
    setPicker(null);
  };
  const toggle = (key: "icon" | "cover") => setPicker(picker === key ? null : key);
  useEffect(() => {
    if (!asked) return;
    add(asked);
    onAsked?.();
  }, [asked]);
  const classes = ["kasten-page-header", background ? "has-cover" : "", glyph ? "has-icon" : ""].filter(Boolean);

  return (
    <header ref={header} className={classes.join(" ")}>
      {background && (
        <div className="kasten-page-cover" style={{ background }}>
          {/* The picture itself is the button: nothing lies on it. */}
          <button ref={coverButton} type="button" className="kasten-page-cover-open" aria-label="Change cover" aria-haspopup="dialog" aria-expanded={picker === "cover"} onClick={() => toggle("cover")} />
          {picker === "cover" && (
            <CoverPicker
              anchor={coverButton}
              onPick={(cover) => {
                onChange("cover", cover);
                setPicker(null);
              }}
              onRemove={() => remove("cover")}
              onClose={() => setPicker(null)}
              onUpload={files?.save}
            />
          )}
        </div>
      )}
      <div className="kasten-page-column kasten-page-heading">
        {glyph && (
          <div className="kasten-page-icon-wrap">
            <button ref={iconButton} type="button" className="kasten-page-icon" aria-label="Change icon" aria-haspopup="dialog" aria-expanded={picker === "icon"} onClick={() => toggle("icon")}>
              {line ? <Icon name={line} className="size-[calc(5em/6)] text-muted" strokeWidth={1.25} /> : glyph}
            </button>
            {picker === "icon" && (
              <EmojiPicker
                anchor={iconButton}
                onPick={(emoji) => {
                  onChange("icon", emoji);
                  setPicker(null);
                }}
                onRemove={() => remove("icon")}
                onClose={() => setPicker(null)}
              />
            )}
          </div>
        )}
        <div className="kasten-page-controls">
          {fresh && (
            <>
              {!glyph && (
                <button type="button" aria-label="Add icon" onClick={() => add("icon")}>
                  <Icon name="smile" className="size-3.5" /> Add icon
                </button>
              )}
              {!background && (
                <button type="button" aria-label="Add cover" onClick={() => add("cover")}>
                  <Icon name="image" className="size-3.5" /> Add cover
                </button>
              )}
              {onAddProperty && (
                <button type="button" onClick={onAddProperty}>
                  <Icon name="list-plus" className="size-3.5" /> Add property
                </button>
              )}
              {onAddTag && (
                <button type="button" onClick={onAddTag}>
                  <Icon name="tag" className="size-3.5" /> Add tag
                </button>
              )}
            </>
          )}
        </div>
        <div ref={titleRow} className={`kasten-page-title-row${date ? " has-date" : ""}`}>
          {/* A heading for screen readers to jump to, with no look of its own: the field in it has that. */}
          <h1 className="kasten-page-name" aria-label={meta.title.trim() || "Untitled"}>
            <TitleField
              value={meta.title}
              onChange={(title) => onChange("title", title)}
              onEnter={onEnterBody}
              onDone={onTitleDone}
              onPaste={onTitlePaste}
              readOnly={titleReadOnly}
              autoFocus={autoFocusTitle}
              mayFocus={mayFocusTitle}
              onDate={onDate}
              weekStart={weekStart}
              spellCheck={spellCheck}
            />
          </h1>
          {mark}
          {date && (
            <div className="kasten-page-date-slot">
              <span className="kasten-page-date" role="group" aria-label={`Date: ${longDay(date)}`}>
                <Icon name="calendar" className="size-3.5" />
                {shortDay(date)}
                {onDate && (
                  <button type="button" aria-label="Remove date" title="Remove date" onClick={() => onDate(null)}>
                    <Icon name="close" className="size-3" />
                  </button>
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/** The title: one paragraph of plain text that wraps and grows. */
interface TitleFieldProps {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  onDone?: () => void;
  onPaste?: (clip: Clip, whole: boolean) => boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  mayFocus?: (title: HTMLElement) => boolean;
  onDate?: (day: string | null) => void;
  weekStart?: () => number;
  spellCheck?: boolean;
}

/** Webviews that size a text area to its text themselves (CSS
 * `field-sizing: content`), with no layout forced from script. */
const SIZES_ITSELF = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content");

function TitleField({ value, onChange, onEnter, onDone, onPaste, readOnly, autoFocus, mayFocus, onDate, weekStart, spellCheck }: TitleFieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const opening = useNews();
  useEffect(() => {
    const title = ref.current;
    if (opening(autoFocus) && autoFocus && title && (mayFocus?.(title) ?? true)) title.focus();
  }, [autoFocus]);

  // The date menu for an `@` typed in the title, which reads the latest props.
  const menu = useRef<DateMenu | null>(null);
  const latest = useRef({ onChange, onDate, weekStart });
  useEffect(() => {
    latest.current = { onChange, onDate, weekStart };
  });
  useEffect(() => () => menu.current?.close(), []);
  const pick = (day: string) => {
    const field = ref.current;
    if (!field) return;
    const caret = field.selectionStart ?? field.value.length;
    const at = atQuery(field.value, caret);
    const title = at ? withoutAt(field.value, at.from, caret) : field.value;
    latest.current.onChange(title);
    latest.current.onDate?.(day);
    // The title is set again on the next render, which moves the caret to its end.
    const place = Math.min(at?.from ?? title.length, title.length);
    setTimeout(() => field.setSelectionRange(place, place), 0);
  };
  const watch = (field: HTMLTextAreaElement) => {
    if (!onDate || readOnly) return;
    const at = atQuery(field.value, field.selectionStart ?? field.value.length);
    if (!at) return menu.current?.close();
    menu.current ??= new DateMenu(
      () => ref.current?.getBoundingClientRect() ?? { left: 0, top: 0, right: 0, bottom: 0 },
      () => latest.current.weekStart?.() ?? 1,
      pick,
    );
    menu.current.show(at.query);
  };
  useLayoutEffect(() => {
    const field = ref.current;
    // Reading scrollHeight lays out the whole new page before it paints.
    if (!field || SIZES_ITSELF) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    };
    fit();
    // The column narrows when a panel opens, and fonts load late: refit then.
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    observer?.observe(field.parentElement ?? field);
    void document.fonts?.ready.then(fit);
    return () => observer?.disconnect();
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      className="kasten-page-title"
      placeholder="Untitled"
      aria-label="Page title"
      spellCheck={spellCheck}
      readOnly={readOnly}
      value={value}
      onChange={(event) => {
        onChange(event.target.value.replace(/\s*[\r\n]+\s*/g, " "));
        watch(event.target);
      }}
      onPaste={(event) => {
        const { selectionStart: from, selectionEnd: to, value: now } = event.currentTarget;
        const read = (type: string) => event.clipboardData.getData(type);
        if (!readOnly && onPaste?.({ text: read("text/plain"), html: read("text/html") }, now.slice(0, from).trim() === "" && now.slice(to).trim() === "")) event.preventDefault();
      }}
      onSelect={(event) => watch(event.currentTarget)}
      onBlur={() => {
        menu.current?.close();
        onDone?.();
      }}
      onKeyDown={(event) => {
        // Enter in the middle of an input method's composition confirms a word; it is not the end of the title.
        if (composing(event.nativeEvent)) return;
        if (menu.current?.isOpen && menu.current.handleKey(event.nativeEvent)) return event.preventDefault();
        const field = event.currentTarget;
        const atEnd = field.selectionStart === field.value.length;
        if (event.key === "Enter" || (event.key === "ArrowDown" && atEnd)) {
          event.preventDefault();
          onDone?.();
          onEnter();
        }
      }}
    />
  );
}
