// What a page says of itself, under its title: its properties, and its tags,
// each a line of its own (HeadLine.tsx) that is there once there is something
// in it. "Add" in the page's menu starts one, and so do the words above the
// title of an empty page. The editors are the right panel's
// (panel/properties), so a value edited here or there is the same edit.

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
import type { Adding } from "../../panel/properties/PropertiesGroup";
import { TagEditor } from "../../panel/properties/TagEditor";
import { usePropertyEdits } from "../../panel/properties/use-property-edits";
import { propOf } from "../../panel/properties/values";
import { tagPlace } from "../../tags/place";
import { howFrom, useWorkspace } from "../store";
import { HeadLine } from "./HeadLine";
import { FirstValues, foldedWords, useFolded } from "./PropertiesFold";
import { setFoldChoice } from "./properties-fold";

interface PagePropertiesProps {
  note: NoteMeta;
  page: PanelPage;
  /** What is being added: its line shows for it. */
  adding: Adding;
  onAdding(adding: Adding): void;
}

export function PageProperties({ note, page, adding, onAdding }: PagePropertiesProps) {
  const { schemas, tags, props, groups, otherKeys, saveProp, changeTags } = usePropertyEdits(note, page);
  const folded = useFolded(note, adding === "property");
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
  // Folded by a shortcut from inside a row: the keyboard stays, on the line over it.
  const line = useRef<HTMLButtonElement>(null);
  const held = useRef<Element | null>(null);
  useEffect(() => {
    if (folded && held.current && !held.current.isConnected && focusIsLost()) line.current?.focus({ preventScroll: true });
    held.current = null;
  }, [folded]);

  // One row per key, though two tags' schemas may both name it.
  const seen = new Set<string>();
  const typed = groups.flatMap(({ schema }) => schema.properties.filter((def) => !seen.has(def.key) && seen.add(def.key)));
  const some = adding === "property" || typed.length + otherKeys.length > 0;
  const tagged = adding === "tag" || tags.length > 0;
  if (!some && !tagged) return null;
  return (
    <div className="kasten-page-props">
      {some && (
        <FoldBox as="section" open={!folded} aria-label="Properties">
          <HeadLine icon="list" name="Properties" button={line} open={!folded} onFold={() => setFoldChoice(note, !folded)} says={folded ? foldedWords(note) : undefined}>
            {folded && <FirstValues note={note} defs={typed} />}
          </HeadLine>
          {!folded && (
            <div data-fold-body="" className="kasten-page-props-rows">
              <dl ref={list} className="kasten-props" onFocus={(e) => void (held.current = e.target)} onBlur={() => void (held.current = null)}>
                {typed.map((def) => (
                  <div key={def.key} className="kasten-prop">
                    <dt title={def.key}>
                      <span>{def.key}</span>
                    </dt>
                    <dd>
                      <PropField def={def} value={propOf(props, def.key)} label={def.key} self={note.path} onSave={(value) => void saveProp(def.key, value)} />
                    </dd>
                  </div>
                ))}
                {schemas !== null && <OtherRows keys={otherKeys} props={props} onSave={(key, value) => void saveProp(key, value)} />}
              </dl>
              {adding === "property" ? (
                <NewProperty
                  taken={Object.keys(props)}
                  onCancel={() => {
                    setBack(true);
                    onAdding(null);
                  }}
                  onAdd={(key, value) => {
                    onAdding(null);
                    setAdded(key);
                    void saveProp(key, value);
                  }}
                />
              ) : (
                <button type="button" className="kasten-page-props-add" autoFocus={back} onClick={() => onAdding("property")}>
                  <Icon name="plus" className="size-4" /> Add property
                </button>
              )}
            </div>
          )}
        </FoldBox>
      )}
      {tagged && (
        <section aria-label="Tags">
          <HeadLine icon="tag" name="Tags">
            <TagEditor
              words
              tags={tags}
              schemas={schemas}
              onAdd={(tag) => void changeTags([tag], [])}
              onRemove={(tag) => void changeTags([], [tag])}
              onOpen={(tag, event) => useWorkspace.getState().go(tagPlace(tag), howFrom(event))}
              adding={adding === "tag"}
              onAdding={(on) => onAdding(on ? "tag" : null)}
            />
          </HeadLine>
        </section>
      )}
    </div>
  );
}
