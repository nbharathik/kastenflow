import { ICONS } from "../../ui/icons";
import { Icon, type IconName } from "../../ui/Icon";
import { Section } from "./Section";

const NAMES = Object.keys(ICONS) as IconName[];

export function IconsSection() {
  return (
    <Section id="icons" title="Icons" note={`All ${NAMES.length} names in the icon set, drawn at the kit's usual size.`}>
      <div className="design-grid">
        {NAMES.map((name) => (
          <div key={name} className="design-icon">
            <Icon name={name} className="size-5" />
            <span className="design-name" title={name}>
              {name}
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** The fields the app styles today: `.ui-field` is the only one in the kit, shown as found, with the controls that carry no class. */
export function FieldsSection() {
  return (
    <Section id="fields" title="Fields" note="The text field class in the kit (ui-field) on each element it is used on, and a native checkbox beside it.">
      <div className="design-grid">
        <input className="ui-field" placeholder="A text field" aria-label="Empty field" />
        <input className="ui-field" defaultValue="With a value" aria-label="Field with a value" />
        <input className="ui-field" defaultValue="Disabled" disabled aria-label="Disabled field" />
        <input className="ui-field" type="search" placeholder="Search" aria-label="Search field" />
        <select className="ui-field" aria-label="Select field" defaultValue="one">
          <option value="one">A select</option>
          <option value="two">Another choice</option>
        </select>
        <textarea className="ui-field" placeholder="A text area" aria-label="Text area" />
        <label className="design-cell">
          <input type="checkbox" defaultChecked /> A checkbox
        </label>
      </div>
    </Section>
  );
}
