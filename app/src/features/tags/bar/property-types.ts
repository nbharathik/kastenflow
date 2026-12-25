/** The types a property can have, as the menus call them. */
export const PROPERTY_TYPES: readonly { type: string; label: string }[] = [
  { type: "text", label: "Text" },
  { type: "number", label: "Number" },
  { type: "select", label: "Select" },
  { type: "multi_select", label: "Multi-select" },
  { type: "date", label: "Date" },
  { type: "checkbox", label: "Checkbox" },
  { type: "url", label: "Link" },
  { type: "relation", label: "Relation" },
  { type: "formula", label: "Formula" },
];
