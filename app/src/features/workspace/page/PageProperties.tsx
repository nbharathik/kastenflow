// A page's tags and properties under its title, as in Notion. Hidden while
// the page has none; "Add property" in the header's controls shows them.
// The editors are the right panel's (panel/properties), so a value edited
// here or there is the same edit.

import "../../panel/properties/chips.css";
import "../../panel/properties/properties.css";
import "./page-properties.css";

import { useEffect, useRef, useState } from "react";

import { FoldBox } from "../../../lib/FoldBox";
import type { NoteMeta } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { focusIsLost } from "../../../ui/place";
import type { PanelPage } from "../../panel/page-edit";
import { PropField } from "../../panel/properties/fields";
import { NewProperty, OtherRows } from "../../panel/properties/OtherProperties";
import { TagEditor } from "../../panel/properties/TagEditor";
import { usePropertyEdits } from "../../panel/properties/use-property-edits";
import { propOf } from "../../panel/properties/values";
import { useFoldedHome } from "../../projects/home-fold";
import { VIEW_KEYS } from "./properties-fold";
import { FoldBar, useFolded } from "./PropertiesFold";

interface PagePropertiesProps {
  note: NoteMeta;
  page: PanelPage;
  /** A new property is being named. */
  adding: boolean;
  onAdding(adding: boolean): void;
}

export function PageProperties({ note, page, adding, onAdding }: PagePropertiesProps) {
  const { schemas, tags, props, groups, otherKeys, saveProp, changeTags } = usePropertyEdits(note, page);
  const folded = useFolded(note, adding);
  // A property just added is ready for its value: the form that had the focus is gone.
  const list = useRef<HTMLDListElement>(null);
  // Cancelled, the form gives the keyboard back to the button it took the place of.
  const [back, setBack] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const here = added !== null && added in props;
  useEffect(() => {
    if (!here) return;
    if (focusIsLost()) list.current?.querySelector<HTMLElement>(`[aria-label="${added}"]`)?.focus();
    setAdded(null);
  }, [here, added]);
  // Folded by a shortcut from inside a row: the keyboard stays, on the line that took the rows' place.
  const toggle = useRef<HTMLButtonElement>(null);
  const held = useRef<Element | null>(null);
  useEffect(() => {
    if (folded && held.current && !held.current.isConnected && focusIsLost()) toggle.current?.focus({ preventScroll: true });
    held.current = null;
  }, [folded]);
  const home = useFoldedHome(note);
  const none = !adding && tags.length === 0 && Object.keys(props).every((key) => VIEW_KEYS.has(key));
  if (none && !home) return null;
  // One row per key, though two tags' schemas may both name it.
  const seen = new Set<string>();
  const typed = groups.flatMap(({ tag, schema }) => schema.properties.filter((def) => !seen.has(def.key) && seen.add(def.key)).map((def) => ({ tag, def })));

  return (
    <FoldBox as="section" open={!folded} className="kasten-page-props kasten-page-column" aria-label={none ? "Project home" : "Properties"}>
      <FoldBar note={note} defs={typed.map((t) => t.def)} folded={folded} none={none} toggle={toggle} />
      {!folded && !none && (
      <div data-fold-body="">
      <dl ref={list} className="kasten-props" onFocus={(e) => void (held.current = e.target)} onBlur={() => void (held.current = null)}>
        <div className="kasten-prop is-tags">
          <dt>
            <Icon name="tag" className="size-4" /> Tags
          </dt>
          <dd>
            <TagEditor tags={tags} schemas={schemas} onAdd={(tag) => void changeTags([tag], [])} onRemove={(tag) => void changeTags([], [tag])} />
          </dd>
        </div>
        {typed.map(({ tag, def }) => (
          <div key={def.key} className="kasten-prop">
            <dt title={`#${tag}, ${def.type.replace("_", " ")}`}>
              <Icon name="list" className="size-4" /> {def.key}
            </dt>
            <dd>
              <PropField def={def} value={propOf(props, def.key)} label={def.key} self={note.path} onSave={(value) => void saveProp(def.key, value)} />
            </dd>
          </div>
        ))}
        {schemas !== null && <OtherRows keys={otherKeys} props={props} onSave={(key, value) => void saveProp(key, value)} />}
      </dl>
      {adding ? (
        <NewProperty
          taken={Object.keys(props)}
          onCancel={() => {
            setBack(true);
            onAdding(false);
          }}
          onAdd={(key, value) => {
            onAdding(false);
            setAdded(key);
            void saveProp(key, value);
          }}
        />
      ) : (
        <button type="button" className="kasten-page-props-add" autoFocus={back} onClick={() => onAdding(true)}>
          <Icon name="plus" className="size-4" /> Add property
        </button>
      )}
      </div>
      )}
    </FoldBox>
  );
}
