// What parts and their settings are called in the app, in plain words.

const PARTS: Readonly<Record<string, string>> = {
  clock: "Clock",
  countdown: "Countdown",
  counter: "Counter",
  progress: "Progress bar",
  button: "Button",
  list: "List",
  number: "Number",
  habit: "Habit",
  chart: "Chart",
  box: "Box",
  columns: "Columns",
  tabs: "Tabs",
  text: "Text",
  table: "Table",
  slider: "Slider",
  choice: "Choice",
  field: "Field",
  form: "Form",
  steps: "Steps",
  sum: "Sum",
};

const SETTINGS: Readonly<Record<string, string>> = {
  as: "Shown as",
  ask: "Ask for the words",
  body: "Ask for the text",
  by: "Grouped by",
  calc: "Worked-out columns",
  columns: "Columns",
  date: "Show the day",
  decimals: "Decimals",
  do: "What it does",
  done: "Done",
  edit: "Can be typed in",
  face: "Face",
  formula: "Formula",
  from: "Worked out from",
  goal: "Goal",
  help: "Help",
  hint: "Hint",
  hours: "Hours",
  limit: "At most",
  max: "Largest",
  min: "Smallest",
  more: "Paragraphs",
  name: "Name in sums",
  note: "Note",
  numbered: "Numbered",
  open: "Open first",
  option: "Options",
  order: "Order",
  page: "Page",
  project: "Project",
  property: "Property",
  row: "Rows",
  seconds: "Show seconds",
  show: "Look at",
  size: "Size",
  sort: "Sorted by",
  state: "State",
  step: "Step",
  table: "Table in the page",
  tag: "Tag",
  take: "Work out",
  template: "Template",
  text: "Words",
  timer: "Timer",
  to: "To",
  total: "Totals",
  type: "Kind",
  under: "Under the heading",
  unit: "Unit",
  value: "Value",
  weeks: "Weeks shown",
  when: "When",
  where: "Where",
  widths: "Widths",
  zone: "Time zones",
};

/** Settings that mean something else in one kind of part. */
const IN_PART: Readonly<Record<string, string>> = {
  "button.to": "In the page",
  "countdown.to": "Counts to",
  "countdown.done": "Words at the end",
  "choice.value": "Picked",
  "form.ask": "Asks for",
  "habit.goal": "Days a week",
  "habit.done": "Days done",
  "steps.done": "Ticked",
  "steps.step": "Steps",
};

const sentence = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1).replaceAll("_", " ");

/** What a kind of part is called; an unknown one by its own word. */
export const partName = (kind: string): string => (Object.hasOwn(PARTS, kind) ? PARTS[kind]! : sentence(kind));

/** What a setting is called, in one kind of part where that matters. */
export function settingName(key: string, kind = ""): string {
  const own = `${kind}.${key}`;
  if (Object.hasOwn(IN_PART, own)) return IN_PART[own]!;
  return Object.hasOwn(SETTINGS, key) ? SETTINGS[key]! : sentence(key);
}
