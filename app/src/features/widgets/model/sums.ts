// Works out a sum from the values of the other parts. It never throws and
// never gives back what is no number.

import type { Expr } from "./formula";
import { parse, Stop } from "./formula";
import type { Value } from "./types";
import { dayNumber } from "./values";

export { figure } from "./figure";

export interface Env {
  /** The value behind a name; null when it is empty, undefined when there is no such part. */
  get(name: string): Value | undefined;
  column(table: string, column: string): readonly Value[] | undefined;
  today: string;
  /** What a person calls the part behind a name, for the words of a problem. */
  title?(name: string): string | undefined;
  /** Why the part behind a name has no value, when it has a reason of its own. */
  why?(name: string): string | undefined;
}

export type Outcome = { value: Value } | { problem: string };

const KEPT = 300;
const trees = new Map<string, Expr | Stop>();

/** The tree of a formula, kept as a slider's drag works out the same one again and again. */
function treeOf(formula: string): Expr {
  let tree = trees.get(formula);
  if (!tree) {
    try {
      tree = parse(formula);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      tree = error;
    }
    if (trees.size >= KEPT) trees.delete(trees.keys().next().value!);
    trees.set(formula, tree);
  }
  if (tree instanceof Stop) throw tree;
  return tree;
}

const COLUMN = "A whole column needs a function, such as sum(items.price)";
const isList = (value: Value | undefined): value is readonly Value[] => Array.isArray(value);

export function evaluate(formula: string, env: Env): Outcome {
  try {
    const value = work(treeOf(formula), env);
    if (isList(value)) throw new Stop(COLUMN);
    return { value };
  } catch (error) {
    return { problem: error instanceof Stop ? error.problem : "This sum cannot be worked out" };
  }
}

/** Every name a formula uses, or null when it cannot be read. A column is `table.column`. */
export function namesIn(formula: string): string[] | null {
  const names: string[] = [];
  const walk = (tree: Expr): void => {
    if (tree.is === "name") names.push(tree.name);
    else if (tree.is === "column") names.push(`${tree.table}.${tree.column}`);
    else if (tree.is === "minus") walk(tree.of);
    else if (tree.is === "op") [tree.left, tree.right].forEach(walk);
    else if (tree.is === "call") tree.args.forEach(walk);
  };
  try {
    walk(treeOf(formula));
    return names;
  } catch {
    // Only asked to know whether it reads; `evaluate` says what is wrong.
    return null;
  }
}

/** `Score = cost * 3` as the column's title and its formula. */
export function calcOf(line: string): { title: string; formula: string } | null {
  const [, title = "", formula = ""] = /^([^=]*)=(.*)$/s.exec(line) ?? [];
  return title.trim() === "" || formula.trim() === "" ? null : { title: title.trim(), formula: formula.trim() };
}

const isEmpty = (value: Value): boolean => value === null || (typeof value === "string" && value.trim() === "");

/** A tree's value; an empty one stops the sum and says which part is empty. */
function work(tree: Expr, env: Env): Value {
  switch (tree.is) {
    case "value":
      return tree.value;
    case "name": {
      const value = env.get(tree.name);
      if (value === undefined) throw new Stop(env.why?.(tree.name) ?? `There is no “${tree.name}” in this widget`);
      if (isEmpty(value)) throw new Stop(`“${env.title?.(tree.name) ?? tree.name}” is empty`, true);
      return typeof value === "number" ? sound(value) : value;
    }
    case "column": {
      const column = env.column(tree.table, tree.column);
      if (column) return column;
      const table = env.title?.(tree.table);
      throw new Stop(table ? `“${table}” has no column “${tree.column}”` : `There is no column “${tree.table}.${tree.column}” in this widget`);
    }
    case "minus":
      return sound(-number(work(tree.of, env)));
    case "op":
      return operate(tree.op, work(tree.left, env), work(tree.right, env));
    case "call":
      return call(tree.name, tree.args, env);
  }
}

function sound(value: number): number {
  if (Number.isNaN(value)) throw new Stop("This sum has no answer");
  if (!Number.isFinite(value)) throw new Stop("The answer is too large");
  return value === 0 ? 0 : value;
}

function number(value: Value): number {
  if (typeof value === "number") return value;
  if (isList(value)) throw new Stop(COLUMN);
  throw new Stop(typeof value === "boolean" ? "Yes or no is not a number" : `“${value}” is not a number`);
}

function same(a: Value, b: Value): boolean {
  if (isList(a) || isList(b)) throw new Stop(COLUMN);
  // 0.1 + 0.2 is 0.3 to everyone who does not store numbers as bits.
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
  if (typeof a === "string" && typeof b === "string") return a.trim().toLowerCase() === b.trim().toLowerCase();
  return a === b;
}

function operate(op: string, a: Value, b: Value): Value {
  if (op === "=") return same(a, b);
  if (op === "!=") return !same(a, b);
  if (/[<>]/.test(op)) {
    const days = [dayIn(a), dayIn(b)] as const;
    const [x, y] = days[0] !== null && days[1] !== null ? [days[0], days[1]] : [number(a), number(b)];
    if (same(x, y)) return op.endsWith("=");
    return op.startsWith("<") ? x < y : x > y;
  }
  const [x, y] = [number(a), number(b)];
  if (y === 0 ? op === "/" || op === "%" : op === "^" && x === 0 && y < 0) throw new Stop("A number cannot be divided by zero");
  switch (op) {
    case "+":
      return sound(x + y);
    case "-":
      return sound(x - y);
    case "*":
      return sound(x * y);
    case "/":
      return sound(x / y);
    case "%":
      return sound(x % y);
    default:
      return sound(x ** y);
  }
}

/** The day of a day, or of a day with a time. */
function dayIn(value: Value): number | null {
  if (typeof value !== "string") return null;
  const day = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{1,2}:\d{2}.*)?$/.exec(value.trim())?.[1];
  return day ? dayNumber(day) : null;
}

/** Half goes away from zero, and 1.005 counts as the 1.005 it was written as. */
function rounded(value: number, digits: number): number {
  const shifted = (text: string, by: number) => {
    const [head, exponent = "0"] = text.split("e");
    return Number(`${head}e${Number(exponent) + by}`);
  };
  const whole = Math.round(shifted(String(Math.abs(value)), digits));
  return sound(Math.sign(value) * shifted(String(whole), -digits));
}

/** The numbers of a function's values, a column's among them; a column's empty cells are left out. */
function numbers(args: readonly Expr[], env: Env): number[] {
  return args.flatMap((arg) => {
    const value = work(arg, env);
    return isList(value) ? value.filter((cell) => !isEmpty(cell)).map(number) : [number(value)];
  });
}

/** What `run` gives, or `other` when something in it is empty. */
function orEmpty(run: () => Value, other: () => Value): Value {
  try {
    return run();
  } catch (error) {
    if (error instanceof Stop && error.empty) return other();
    throw error;
  }
}

function call(name: string, args: readonly Expr[], env: Env): Value {
  const arg = (index: number) => work(args[index]!, env);
  switch (name) {
    case "if": {
      const answer = arg(0);
      if (typeof answer !== "boolean") throw new Stop("“if” begins with a question, such as a > b");
      return arg(answer ? 1 : 2);
    }
    case "if_empty":
      return orEmpty(() => arg(0), () => arg(1));
    case "count": {
      const values = args.flatMap((one) => orEmpty(() => work(one, env), () => null));
      return values.filter((value) => !isEmpty(value)).length;
    }
    case "sum":
      return sound(numbers(args, env).reduce((a, b) => a + b, 0));
    case "average":
    case "min":
    case "max": {
      const list = numbers(args, env);
      if (list.length === 0) throw new Stop("The column has no numbers yet", true);
      if (name === "average") return sound(list.reduce((a, b) => a + b, 0) / list.length);
      return list.reduce((a, b) => (name === "min" ? Math.min(a, b) : Math.max(a, b)));
    }
    case "round": {
      const digits = args.length > 1 ? number(arg(1)) : 0;
      if (!Number.isInteger(digits) || digits < 0 || digits > 10) throw new Stop("“round” takes 0 to 10 digits");
      return rounded(number(arg(0)), digits);
    }
    case "floor":
      return sound(Math.floor(number(arg(0))));
    case "ceil":
      return sound(Math.ceil(number(arg(0))));
    case "abs":
      return Math.abs(number(arg(0)));
    case "sqrt": {
      const value = number(arg(0));
      if (value < 0) throw new Stop("A number below zero has no square root");
      return Math.sqrt(value);
    }
    case "payment": {
      const [amount, rate, times] = [number(arg(0)), number(arg(1)), number(arg(2))];
      if (times <= 0) throw new Stop("A loan is paid back at least once");
      return sound(rate === 0 ? amount / times : (amount * rate) / (1 - (1 + rate) ** -times));
    }
    default: {
      const value = arg(0);
      const day = dayIn(value);
      const today = dayNumber(env.today);
      if (day === null || today === null) throw new Stop(`“${String(value)}” is not a day; a day is written 2026-12-31`);
      return name === "days_until" ? day - today : today - day;
    }
  }
}
