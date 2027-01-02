// The widgets the slash menu offers, each with settings that are of use at
// once. The kinds that say nothing before a day or words are given open their
// settings as they are inserted.

import { dayFrom } from "../../../../lib/dates";
import type { Choice } from "../menus/catalog";

const SECTION = "Widgets";

interface WidgetChoice {
  key: string;
  label: string;
  icon: string;
  description: string;
  keywords: string[];
  source(): string;
  /** Opens its settings as it is inserted. */
  asks?: true;
}

const WIDGETS: readonly WidgetChoice[] = [
  { key: "counter", label: "Counter", icon: "icon:hash", description: "A number with minus and plus.", keywords: ["count", "tally", "number", "goal"], source: () => "counter: Counter\nvalue: 0" },
  { key: "progress", label: "Progress bar", icon: "icon:gauge", description: "How far something is, from a number or this page's to-dos.", keywords: ["progress", "bar", "percent", "goal", "done"], source: () => "progress: To-dos on this page\nfrom: page" },
  { key: "clock", label: "Clock", icon: "icon:clock", description: "The time, here or in other cities.", keywords: ["time", "world", "zone", "timezone"], source: () => "clock" },
  { key: "countdown", label: "Countdown", icon: "icon:calendar-days", description: "The days left until a date.", keywords: ["days", "until", "date", "deadline", "event"], source: () => `countdown: The big day\nto: ${dayFrom(30)}`, asks: true },
  { key: "timer", label: "Timer", icon: "icon:clock", description: "A timer to start, 25 minutes long.", keywords: ["timer", "pomodoro", "focus", "minutes", "stopwatch"], source: () => "countdown: Focus\ntimer: 25m" },
  { key: "habit", label: "Habit tracker", icon: "icon:check", description: "Days as small squares to tick.", keywords: ["habit", "streak", "daily", "tracker", "routine"], source: () => "habit: Read\ngoal: 5" },
  { key: "button", label: "Button", icon: "icon:pointer", description: "One click that adds a to-do, a page or a journal line, or resets a list.", keywords: ["button", "action", "click", "reset", "template"], source: () => "button: Add a to-do\ndo: add task\ntext: New to-do", asks: true },
  { key: "task-list", label: "List of to-dos", icon: "icon:todo", description: "To-dos from all your pages that fit, always up to date.", keywords: ["tasks", "query", "due", "today", "agenda", "list"], source: () => "list: Due this week\nshow: tasks\nwhen: next 7 days", asks: true },
  { key: "page-list", label: "Live list of pages", icon: "icon:page", description: "Pages that fit, always up to date, such as those changed lately.", keywords: ["pages", "query", "recent", "notes", "list"], source: () => "list: Changed lately\nshow: pages\nwhen: last 7 days", asks: true },
  { key: "live-number", label: "Number", icon: "icon:sigma", description: "One number from your to-dos or pages.", keywords: ["number", "count", "sum", "average", "stat", "query"], source: () => "number: Open to-dos\nshow: tasks", asks: true },
  { key: "chart", label: "Chart", icon: "icon:graph", description: "Bars, a line or a pie from a few numbers.", keywords: ["chart", "graph", "bars", "line", "pie", "plot"], source: () => "chart: Hours\ncolumns: Day | Hours\nrow: Monday | 3\nrow: Tuesday | 5\nrow: Wednesday | 4", asks: true },
  { key: "form", label: "Form", icon: "icon:list-plus", description: "Asks for a tag's properties and makes a page of each answer.", keywords: ["form", "entry", "log", "survey", "input", "fill", "database"], source: () => "form", asks: true },
  {
    key: "calculator",
    label: "Calculator",
    icon: "icon:sigma",
    description: "Fields and sliders with a sum that follows them.",
    keywords: ["calculator", "sum", "formula", "slider", "field"],
    source: () => "box: Split the bill\n- field: Bill\n  value: 60\n- slider: Tip\n  value: 10\n  max: 30\n  unit: %\n- slider: People\n  value: 2\n  min: 1\n  max: 12\n- sum: Each pays\n  formula: bill * (1 + tip / 100) / people\n  decimals: 2",
    asks: true,
  },
];

export const WIDGET_CHOICES: Choice[] = [
  { key: "ask-block", label: "Ask for a block…", icon: "icon:sparkle", description: "Say what you need: a calculator, a chart, a tracker.", keywords: ["ask", "ai", "block", "widget", "make", "generate", "tool"], section: SECTION, action: { type: "widget", ask: true } },
  ...WIDGETS.map(
    ({ key, label, icon, description, keywords, source, asks }): Choice => ({ key, label, icon, description, keywords: [...keywords, "widget"], section: SECTION, action: { type: "widget", source, ...(asks ? { open: true } : {}) } }),
  ),
];
