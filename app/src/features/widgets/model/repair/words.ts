// The other words people and models use for the parts of a widget, their
// settings and the choices of a setting, all in one place.

import { infoOf, isKnown, settingOf } from "../table";

/** A word without capitals, spaces and signs, so that `progress_bar`, `progressBar` and “Progress bar” are one. */
export function squash(word: string): string {
  return word.toLowerCase().replace(/[^\p{Alphabetic}\p{N}]+/gu, "");
}

/** `kind` alone, or a kind with a setting that the word says too. */
type Meant = readonly [kind: string, key?: string, value?: string];

const words = <T>(table: readonly (readonly [string, T])[]): Map<string, T> => new Map(table.flatMap(([list, meant]) => list.split(" ").map((word) => [word, meant] as const)));

const KINDS = words<Meant>([
  ["input numberinput numberfield inputnumber numericinput numinput spinner", ["field"]],
  ["textinput textfield textbox textarea inputtext", ["field", "type", "text"]],
  ["dateinput datefield datepicker dayinput inputdate date", ["field", "type", "day"]],
  ["select radio radiogroup radiobuttons options picker segmented segmentedcontrol buttongroup optiongroup", ["choice"]],
  ["dropdown selectbox combobox menu", ["choice", "as", "menu"]],
  ["card section group stack vstack container panel form layout div page fieldset calculator dashboard widget root view", ["box"]],
  ["hstack grid row split sidebyside", ["columns"]],
  ["tabset tabgroup tabview", ["tabs"]],
  ["metric stat kpi statistic bignumber", ["metric"]],
  ["result output calculation computed calculated formula total", ["sum"]],
  ["checklist todolist todo todos checkboxes packinglist checkboxlist stepper", ["steps"]],
  ["timer pomodoro stopwatch", ["countdown"]],
  ["heading header title h1 h2 h3", ["text", "size", "large"]],
  ["paragraph markdown label note caption p description", ["text"]],
  ["progressbar bar gauge meter progressring", ["progress"]],
  ["barchart barschart columnchart graph plot", ["chart"]],
  ["linechart linegraph line", ["chart", "as", "line"]],
  ["piechart pie donut donutchart", ["chart", "as", "pie"]],
  ["habittracker habits streak", ["habit"]],
  ["range rangeslider sliderinput", ["slider"]],
  ["tasklist pagelist query", ["list"]],
  ["datatable spreadsheet decisiontable matrix", ["table"]],
  ["worldclock time", ["clock"]],
  ["tally clicker numberstepper", ["counter"]],
  ["action", ["button"]],
]);

/** Kinds a line of prose or a setting would say too; they count only behind `type:`. */
const ONLY_AS_TYPE = new Set("options date menu row total formula title header label note caption description time range query action result output page widget root view group form line bar pie line p".split(" "));

export function kindOf(word: string): Meant | undefined {
  const bare = word.trim().toLowerCase();
  if (isKnown(bare)) return [bare];
  const flat = squash(word);
  return isKnown(flat) ? [flat] : KINDS.get(flat);
}

/** The kind a line's key names, where it could be a setting's name as well. */
export function kindOfKey(key: string): Meant | undefined {
  return ONLY_AS_TYPE.has(squash(key)) ? undefined : kindOf(key);
}

const SETTINGS = words<readonly string[]>([
  ["default initial initialvalue defaultvalue current currentvalue start startvalue selected selectedvalue checkedvalue", ["value"]],
  ["minimum low lowest from", ["min"]],
  ["maximum high highest", ["max"]],
  ["increment stepsize interval by", ["step"]],
  ["target outof goalvalue", ["goal", "to"]],
  ["total", ["goal"]],
  ["suffix prefix currency units symbol", ["unit"]],
  ["precision digits decimalplaces places fractiondigits", ["decimals"]],
  ["expression expr calculation calc compute equation computed function value", ["formula"]],
  ["description help caption subtitle info details subtext footnote", ["note", "hint", "more"]],
  ["placeholder", ["hint"]],
  ["charttype variant display appearance kind", ["as"]],
  ["options choices values items buttons entries option", ["option"]],
  ["steps items tasks checklist entries todos", ["step"]],
  ["checked completed ticked donedays dates days", ["done"]],
  ["headers header cols fields head", ["columns"]],
  ["rows data entries items values points body datapoints", ["row"]],
  ["range period timeframe daterange timerange due", ["when"]],
  ["status", ["state"]],
  ["source entity entities what", ["show"]],
  ["groupby group grouped xaxis groupedby", ["by"]],
  ["aggregate aggregation function measure", ["take"]],
  ["field prop", ["property"]],
  ["duration length minutes time", ["timer"]],
  ["date until deadline end day enddate targetdate", ["to"]],
  ["message finished ondone donetext donemessage finishedtext", ["done"]],
  ["timezone timezones zones tz cities", ["zone"]],
  ["style", ["face", "as", "size"]],
  ["action type does", ["do"]],
  ["task content body line", ["text"]],
  ["inputtype datatype valuetype format", ["type"]],
  ["id key var variable varname identifier ref slug", ["name"]],
  ["totals footer summary", ["total"]],
  ["computed calculated calcs formulas computedcolumns formula calculatedcolumns", ["calc"]],
  ["sortby orderby", ["sort"]],
  ["direction sortorder", ["order"]],
  ["editable", ["edit"]],
  ["maxrows top maxitems", ["limit"]],
  ["ordered", ["numbered"]],
  ["columnwidths ratio ratios", ["widths"]],
  ["active activetab selected defaulttab", ["open"]],
  ["paragraphs content body text", ["more"]],
  ["filter filters", ["where"]],
  ["tags", ["tag"]],
  ["heading section", ["under"]],
  ["fontsize", ["size"]],
]);

/** The setting of `kind` that a word means, or undefined. */
export function settingFor(kind: string, word: string): string | undefined {
  const bare = word.trim().toLowerCase();
  if (settingOf(kind, bare)) return bare;
  const flat = squash(word);
  if (settingOf(kind, flat)) return flat;
  return SETTINGS.get(flat)?.find((key) => settingOf(kind, key)) ?? ALSO.get(flat)?.find((key) => settingOf(kind, key));
}

/** Words that stand twice above, as they mean something else for another kind. */
const ALSO = new Map<string, readonly string[]>([
  ["items", ["option", "step", "row"]],
  ["entries", ["option", "step", "row"]],
  ["values", ["option", "row"]],
  ["function", ["formula", "take"]],
  ["computed", ["formula", "calc"]],
  ["body", ["row", "text", "more"]],
  ["content", ["text", "more"]],
  ["selected", ["value", "open"]],
  ["total", ["goal", "total"]],
  ["by", ["step"]],
  ["type", ["as"]],
]);

const TITLES = new Set("title label heading question caption header displayname".split(" "));
const WORDS_OF_TEXT = new Set("text content value body markdown words paragraph message".split(" "));

/** Whether a key holds the title of a part of this kind. */
export function isTitle(kind: string, key: string): boolean {
  const flat = squash(key);
  if (kind === "text" && WORDS_OF_TEXT.has(flat)) return true;
  if (settingFor(kind, key) && !["title", "label"].includes(flat)) return false;
  return TITLES.has(flat);
}

const CHILDREN = new Set("parts children items content contents elements widgets components body blocks fields inputs outputs sections controls tabs cards results sums left right".split(" "));

export function isChildren(kind: string, key: string): boolean {
  const flat = squash(key);
  return CHILDREN.has(flat) || (kind === "columns" && flat === "columns");
}

/** A box round settings that says nothing itself. */
export function isWrapper(key: string): boolean {
  return ["settings", "props", "properties", "attributes", "attrs", "config", "configuration", "params"].includes(squash(key));
}

/** Whether a word stands anywhere in the format, which tells `max = 12` from “a = b”. */
export function isWord(word: string): boolean {
  const flat = squash(word);
  return flat !== "" && (SETTINGS.has(flat) || TITLES.has(flat) || kindOf(word) !== undefined || ALL_KEYS.has(flat));
}

const ALL_KEYS = new Set(
  ["clock", "countdown", "counter", "progress", "button", "list", "number", "habit", "chart", "columns", "tabs", "text", "table", "slider", "choice", "field", "steps", "sum"].flatMap((kind) => Object.keys(infoOf(kind)?.settings ?? {})),
);

const CHOICES = words<string>([
  ["bar barchart column vertical", "bars"],
  ["linechart area curve", "line"],
  ["donut doughnut piechart", "pie"],
  ["dropdown select list", "menu"],
  ["radio segmented segment button", "buttons"],
  ["completed complete closed finished", "done"],
  ["pending todo incomplete active uncompleted notdone", "open"],
  ["any both everything", "all"],
  ["task todos", "tasks"],
  ["page notes note documents", "pages"],
  ["month currentmonth thismonths", "this month"],
  ["week currentweek", "this week"],
  ["nextweek upcoming", "next 7 days"],
  ["lastweek pastweek last7", "last 7 days"],
  ["lastmonth last30", "last 30 days"],
  ["late past pastdue", "overdue"],
  ["none undated nodate", "no day"],
  ["asc ascending", "up"],
  ["desc descending", "down"],
  ["avg mean", "average"],
  ["total add", "sum"],
  ["min minimum", "smallest"],
  ["max maximum", "largest"],
  ["number length", "count"],
  ["digital digits", "figures"],
  ["analog analogue", "dial"],
  ["24h", "24"],
  ["12h ampm", "12"],
  ["string str words", "text"],
  ["date", "day"],
  ["int integer float decimal currency percent percentage money numeric", "number"],
  ["big xl lg title h1 h2 heading", "large"],
  ["sm tiny", "small"],
  ["medium md default regular", "normal"],
  ["createtask newtask addtodo task", "add task"],
  ["createpage addpage newnote createnote", "new page"],
  ["journal addjournal logentry appendjournal", "journal line"],
  ["checklist checkall completelist", "tick list"],
  ["reset resetlist unchecklist uncheckall clear clearlist", "untick list"],
]);

/** The option a word means among those a setting has. */
export function choiceFor(options: readonly string[], word: string): string | undefined {
  const flat = squash(word);
  const same = options.find((option) => squash(option) === flat);
  if (same) return same;
  const meant = CHOICES.get(flat);
  return meant !== undefined && options.includes(meant) ? meant : undefined;
}

const UNITS = new Map([["eur", "€"], ["euro", "€"], ["euros", "€"], ["usd", "$"], ["dollar", "$"], ["dollars", "$"], ["gbp", "£"], ["jpy", "¥"], ["inr", "₹"], ["percent", "%"], ["percentage", "%"], ["pct", "%"]]);

export function unitFor(word: string): string {
  return UNITS.get(word.trim().toLowerCase()) ?? word.trim();
}
