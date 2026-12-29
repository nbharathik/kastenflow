// A page's properties in the right panel, one list in two columns: the tags,
// what each tag's schema asks for with a typed editor, then the note's other
// properties. Every edit sends just its key and shows at once; when the core
// refuses it, it rolls back.

import "./chips.css";
import "./properties.css";

import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { focusIsLost } from "../../../ui/place";
import { PanelGroup } from "../../../ui/SidePanel";
import { tagPlace } from "../../tags/place";
import { howFrom, useWorkspace } from "../../workspace/store";
import type { PanelPage } from "../page-edit";
import { PropField } from "./fields";
import { NewProperty, OtherRows } from "./OtherProperties";
import { chipStyle, swatch, type Swatch } from "./schemas";
import { TagEditor } from "./TagEditor";
import { usePropertyEdits } from "./use-property-edits";
import { isEmpty, propOf } from "./values";

/** What is being added to the page. */
export type Adding = "tag" | "property" | null;

/** This many properties without a value show; the others wait behind one row. */
const EMPTY_SHOWN = 6;

interface TypedRow {
  def: PropDef;
  tag: string;
  color: Swatch | null;
}

/** The rows that show, and how many empty ones do not. One in `kept` had a value while the page was open, and stays where it was when that is cleared. */
export function withoutMostEmpty<T extends { def: PropDef }>(rows: readonly T[], props: Readonly<Record<string, unknown>>, kept: ReadonlySet<string>): { shown: T[]; left: number } {
  let empty = 0;
  const shown = rows.filter(({ def }) => !isEmpty(propOf(props, def.key)) || kept.has(def.key) || ++empty <= EMPTY_SHOWN);
  const left = rows.length - shown.length;
  // A row for one property more would take the room of the property.
  return left > 1 ? { shown, left } : { shown: [...rows], left: 0 };
}

interface PropertiesGroupProps {
  note: NoteMeta;
  page: PanelPage;
  adding: Adding;
  /** `byKey`: given up with Escape or Cancel, so the keyboard needs a place again. */
  onAdding: (adding: Adding, byKey?: boolean) => void;
}

export const PropertiesGroup = memo(function PropertiesGroup({ note, page, adding, onAdding }: PropertiesGroupProps) {
  const { schemas, tags, props, groups, otherKeys, saveProp, changeTags } = usePropertyEdits(note, page);
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDListElement>(null);
  const kept = useRef(new Set<string>()).current;

  // One row per key, though two tags' schemas may both name it.
  const seen = new Set<string>();
  const typed = groups.flatMap(({ tag, schema }): TypedRow[] => schema.properties.filter((def) => !seen.has(def.key) && seen.add(def.key)).map((def) => ({ tag, def, color: swatch(schema.color) })));
  for (const { def } of typed) if (!isEmpty(propOf(props, def.key))) kept.add(def.key);
  const several = new Set(typed.map((row) => row.tag)).size > 1;
  const { shown, left } = all ? { shown: typed, left: 0 } : withoutMostEmpty(typed, props, kept);
  // Until the schemas are in, no property knows whether a tag brings it.
  const others = schemas === null ? [] : otherKeys;

  // A property just added is ready for its value: the form that had the focus is gone.
  const [added, setAdded] = useState<string | null>(null);
  const here = added !== null && added in props;
  useEffect(() => {
    if (!here) return;
    if (focusIsLost()) list.current?.querySelector<HTMLElement>(`[aria-label="${added}"]`)?.focus();
    setAdded(null);
  }, [here, added]);

  if (!adding && tags.length + typed.length + others.length === 0) return null;
  return (
    <PanelGroup name="properties" title="Properties" open={adding !== null}>
      <dl ref={list} className="kasten-props" onKeyDown={openValue}>
        {(tags.length > 0 || adding === "tag") && (
          <div className="kasten-prop">
            <dt>Tags</dt>
            <dd>
              <TagEditor
                tags={tags}
                schemas={schemas}
                onAdd={(tag) => void changeTags([tag], [])}
                onRemove={(tag) => void changeTags([], [tag])}
                onOpen={(tag, event) => useWorkspace.getState().go(tagPlace(tag), howFrom(event))}
                adding={adding === "tag"}
                onAdding={(on, byKey) => onAdding(on ? "tag" : null, byKey)}
              />
            </dd>
          </div>
        )}
        {shown.map(({ tag, def, color }) => (
          <div key={def.key} className="kasten-prop">
            <dt title={`${def.key}: #${tag}, ${def.type.replace("_", " ")}`}>
              {several && <span className="kasten-tag-dot" style={chipStyle(color)} aria-hidden="true" />}
              <span>{def.key}</span>
            </dt>
            <dd>
              <PropField def={def} value={propOf(props, def.key)} label={def.key} self={note.path} onSave={(value) => void saveProp(def.key, value)} />
            </dd>
          </div>
        ))}
        <OtherRows keys={others} props={props} onSave={(key, value) => void saveProp(key, value)} />
      </dl>
      {left > 0 && (
        <button
          type="button"
          className="kasten-props-more"
          onClick={() => {
            const first = typed.find((row) => !shown.includes(row))!.def.key;
            setAll(true);
            // The button is gone: the keyboard goes on at the first property it stood for.
            requestAnimationFrame(() => focusIsLost() && list.current?.querySelector<HTMLElement>(`[aria-label="${first}"]`)?.focus());
          }}
        >
          {left} more
        </button>
      )}
      {adding === "property" && (
        <NewProperty
          taken={Object.keys(props)}
          onCancel={() => onAdding(null, true)}
          onAdd={(key, value) => {
            onAdding(null);
            setAdded(key);
            void saveProp(key, value);
          }}
        />
      )}
    </PanelGroup>
  );
});

/** Enter and F2 open the value the keyboard is on: a list of choices drops down, words are selected to write over. (A field that has just saved with Enter has used the key.) */
function openValue(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const field = event.target;
  if (field instanceof HTMLSelectElement && (event.key === "Enter" || event.key === "F2")) {
    event.preventDefault();
    // Refused without a key pressed by a person; the arrows change the value then.
    try {
      field.showPicker?.();
    } catch {
      return;
    }
  } else if (field instanceof HTMLInputElement && event.key === "F2") {
    event.preventDefault();
    field.select();
  }
}
