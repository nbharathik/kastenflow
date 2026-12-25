// Element commands: what the canvas, the toolbar and the Arrange menu do to
// the elements on the slide. Each is one engine operation, so each is one step
// of undo.

import { boundsOf } from "@kasten-slides/canvas";
import type { AlignMode, Arrange, Axis, Element, JsonValue, Text, Transform } from "@kasten-slides/wasm";

import { boxOf } from "../../theme/index.ts";
import { noCrop } from "../aids/crop.ts";
import { type Placed, type Places, cutFor, swapped } from "../commands/tidy.ts";
import { STEP } from "./clipboard.ts";
import { refit } from "./refit.ts";
import { findElement } from "./scope.ts";
import type { EditorSession } from "./session.ts";
import type { Box } from "./types.ts";

/** A JSON merge patch: keys to set, and null to remove one. */
export type Patch = { [key: string]: JsonValue };

/** Where an element ended up after a drag: what changed of its box, turn and flips. */
export interface Placement {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** How long after a tap of an arrow key the next one still belongs to the same step of undo, in milliseconds. */
export const BURST_MS = 800;

export class ElementCommands {
  /** The last nudge: which elements, the revision it made and when, for joining the next tap to it. */
  private burst: { key: string; revision: number; at: number } | null = null;

  /** What was last copied beside itself, and its copies: copying those again repeats the step they were moved by. */
  private copied: { slide: string; from: readonly string[]; to: readonly string[] } | null = null;

  constructor(private readonly s: EditorSession) {}

  private get slideId(): string {
    return this.s.state.slideId;
  }

  private get chosen(): string[] {
    return [...this.s.state.selection];
  }

  /** The elements with these ids, in stacking order: those among the ones in view (the slide's own, or what a group gone into holds), then any other that is somewhere on the slide. */
  find(ids: readonly string[] = this.chosen): Element[] {
    const wanted = new Set(ids);
    const inView = this.s.scope.filter((e) => wanted.has(e.id));
    if (inView.length === wanted.size) return inView;
    const seen = new Set(inView.map((e) => e.id));
    const elsewhere = [...wanted].flatMap((id) => {
      const found = seen.has(id) ? undefined : findElement(this.s.slide.elements, id);
      return found ? [found] : [];
    });
    return [...inView, ...elsewhere];
  }

  /** Where an element is on the slide, whether it says so or its layout does. */
  boxOf(element: Element): Box | null {
    return boxOf(this.s.deck.theme, this.s.slide.layout, element);
  }

  /** Adds elements on top of the slide, selects them and puts the pointer tool back. Resolves to their ids. */
  insert(elements: Element[], at?: number): string[] {
    const done = this.s.run(() => this.s.core.apply("add_elements", { slide: this.slideId, elements, ...(at === undefined ? {} : { at }) }));
    if (!done) return [];
    this.s.setTool("select");
    this.s.select(done.output.ids);
    return done.output.ids;
  }

  /** Changes properties with a merge patch. The same patch goes to every element. */
  patch(patch: Patch, ids: readonly string[] = this.chosen): void {
    if (ids.length === 0) return;
    this.s.run(() => this.s.core.apply("patch_elements", { slide: this.slideId, patches: ids.map((id) => ({ id, patch })) }));
  }

  /** Changes looks: fill, stroke, radius, shadow, opacity, arrows. */
  style(style: Patch, ids: readonly string[] = this.chosen): void {
    this.patch({ style }, ids);
  }

  /** Changes boxes, turns and flips. `join` makes it part of the step before it, which a burst of arrow keys is. */
  transform(items: Transform[], join = false): void {
    if (items.length === 0) return;
    const input = { slide: this.slideId, items };
    this.s.run(() => (join ? this.s.core.applyIntoLast("transform_elements", input) : this.s.core.apply("transform_elements", input)));
  }

  /** Applies where a drag left the elements, by id. */
  place(placements: ReadonlyMap<string, Placement>): void {
    // A group is turned by a number of degrees, where other elements are set to an angle.
    const before = new Map(this.find([...placements.keys()]).map((e) => [e.id, e.type === "group" ? (e.rotation ?? 0) : null]));
    const widened = this.find([...placements.keys()]).flatMap((e) => (Math.abs((this.boxOf(e)?.w ?? 0) - (placements.get(e.id)?.w ?? 0)) > 0.01 ? [e.id] : []));
    this.transform(
      [...placements].map(([id, p]) => ({
        id,
        x: round(p.x),
        y: round(p.y),
        w: round(p.w),
        h: round(p.h),
        ...(p.rotation === undefined ? {} : { rotation: round(p.rotation - (before.get(id) ?? 0)) }),
        ...(p.flipH === undefined ? {} : { flipH: p.flipH }),
        ...(p.flipV === undefined ? {} : { flipV: p.flipV }),
      })),
    );
    // Words in a box made narrower or wider wrap anew.
    void refit(this.s, widened);
  }

  /**
   * Moves the selection by `dx`, `dy` slide units. Taps of the arrow keys that follow one another on the same elements, with
   * nothing else done between them, are one step of undo, as a drag is: a person who nudged five times undoes it once.
   */
  nudge(dx: number, dy: number, ids: readonly string[] = this.chosen): void {
    const items: Transform[] = [];
    for (const element of this.find(ids)) {
      const box = this.boxOf(element);
      if (box && !element.locked) items.push({ id: element.id, x: round(box.x + dx), y: round(box.y + dy) });
    }
    const key = items.map((item) => item.id).join(",");
    const now = Date.now();
    const burst = this.burst;
    const joined = burst !== null && burst.key === key && burst.revision === this.s.state.revision && now - burst.at < BURST_MS;
    this.transform(items, joined);
    this.burst = items.length > 0 ? { key, revision: this.s.state.revision, at: now } : null;
  }

  remove(ids: readonly string[] = this.chosen): void {
    if (ids.length > 0) this.s.run(() => this.s.core.apply("delete_elements", { slide: this.slideId, ids: [...ids] }));
  }

  arrange(to: Arrange, ids: readonly string[] = this.chosen): void {
    if (ids.length > 0) this.s.run(() => this.s.core.apply("reorder_elements", { slide: this.slideId, ids: [...ids], to }));
  }

  /** Groups the selection and selects the group. */
  group(ids: readonly string[] = this.chosen): void {
    if (ids.length < 2) return;
    const done = this.s.run(() => this.s.core.apply("group_elements", { slide: this.slideId, ids: [...ids] }));
    if (done) this.s.select([done.output.group]);
  }

  /** Ungroups the selected groups and selects what they held. Several groups are one step of undo. */
  ungroup(ids: readonly string[] = this.chosen): void {
    const groups = this.find(ids).filter((e) => e.type === "group");
    if (groups.length === 0) return;
    const done = this.s.run(() =>
      this.s.core.applyBatch(groups.map((group) => ["ungroup_element", { slide: this.slideId, id: group.id }] as ["ungroup_element", { slide: string; id: string }])),
    );
    const freed = (done ?? []).flatMap((applied) => ((applied.output as { ids?: string[] }).ids ?? []));
    if (freed.length > 0) this.s.select(freed);
  }

  /** The elements that may be moved and turned: not the locked ones. */
  private free(ids: readonly string[]): Element[] {
    return this.find(ids).filter((e) => !e.locked);
  }

  /** Aligns the elements to each other; one element aligns to the slide. */
  align(mode: AlignMode, ids: readonly string[] = this.chosen): void {
    if (ids.length > 0) this.s.glide(() => this.s.run(() => this.s.core.apply("align_elements", { slide: this.slideId, ids: [...ids], mode })));
  }

  distribute(axis: Axis, ids: readonly string[] = this.chosen): void {
    if (ids.length > 2) this.s.glide(() => this.s.run(() => this.s.core.apply("distribute_elements", { slide: this.slideId, ids: [...ids], axis })));
  }

  /**
   * Makes the others as wide, as tall or as big as the first one picked. Each keeps its top left corner, and a picture is cut to the new
   * shape and never squashed; as wide or as tall alone, it keeps its shape.
   */
  sameSize(what: "width" | "height" | "size", ids: readonly string[] = this.chosen): void {
    const [first, ...others] = ids.flatMap((id) => this.sized(id));
    if (!first) return;
    const items: Transform[] = [];
    const cuts: { id: string; patch: Patch }[] = [];
    for (const { element, box } of others) {
      let w = what === "height" ? box.w : first.box.w;
      let h = what === "width" ? box.h : first.box.h;
      if (element.type === "image" && what === "width") h = (box.h * w) / box.w;
      if (element.type === "image" && what === "height") w = (box.w * h) / box.h;
      if (element.type === "image" && what === "size" && element.src !== "") {
        const crop = noCrop(element.crop);
        const cut = cutFor(crop, box, { w, h });
        if (cut !== crop) cuts.push({ id: element.id, patch: { crop: { ...cut } } });
      }
      if (Math.abs(w - box.w) > 0.01 || Math.abs(h - box.h) > 0.01) items.push({ id: element.id, x: box.x, y: box.y, w: round(w), h: round(h) });
    }
    if (items.length === 0) return;
    const slide = this.slideId;
    this.s.glide(() => this.s.run(() => this.s.core.applyBatch([["transform_elements", { slide, items }], ...(cuts.length > 0 ? [["patch_elements", { slide, patches: cuts }] as ["patch_elements", { slide: string; patches: typeof cuts }]] : [])])));
  }

  /** The element and its box when its size can be set: not a locked one, nor a line, whose box is where its ends are. */
  private sized(id: string): { element: Element; box: Box }[] {
    const element = this.find([id])[0];
    const box = element && this.boxOf(element);
    return element && box && !element.locked && element.type !== "line" && element.type !== "connector" ? [{ element, box }] : [];
  }

  /** The chosen things that can be moved, each with the upright box round it. */
  private movable(ids: readonly string[]): Placed[] {
    return this.find(ids).flatMap((element) => {
      const box = this.boxOf(element);
      return box && !element.locked ? [{ id: element.id, ...boundsOf({ ...box, rotation: element.rotation ?? 0 }) }] : [];
    });
  }

  /** Moves things so that the box round each begins at its new place. */
  private moveTo(things: readonly Placed[], places: Places): void {
    const items = things.flatMap((thing) => {
      const to = places.get(thing.id);
      const element = this.find([thing.id])[0];
      const box = element && this.boxOf(element);
      if (!to || !box || (Math.abs(to.x - thing.x) < 0.01 && Math.abs(to.y - thing.y) < 0.01)) return [];
      return [{ id: thing.id, x: round(box.x + to.x - thing.x), y: round(box.y + to.y - thing.y) }];
    });
    this.s.glide(() => this.transform(items));
  }

  /** Two things change places. */
  swap(ids: readonly string[] = this.chosen): void {
    const things = this.movable(ids);
    const [a, b] = things;
    if (a && b && things.length === 2) this.moveTo(things, swapped(a, b));
  }

  /**
   * Copies the elements 16 units down and right (as a paste is), or `dx` and `dy` away (a drag that copies), and selects the copies.
   * Copying the copies again repeats the step they are from what they were copied from, however they were moved there.
   */
  duplicate(ids: readonly string[] = this.chosen, dx?: number, dy?: number): void {
    if (ids.length === 0) return;
    const offset = dx === undefined && dy === undefined ? this.nextStep(ids) : { dx: round(dx ?? 0), dy: round(dy ?? 0) };
    const slide = this.slideId;
    const done = this.s.run(() => this.s.core.apply("duplicate_elements", { slide, ids: [...ids], ...offset }));
    if (!done) return;
    this.copied = { slide, from: this.find(ids).map((e) => e.id), to: this.find(done.output.ids).map((e) => e.id) };
    this.s.select(done.output.ids);
  }

  /** How far the next copies of `ids` go: as far as `ids` are from what they were copied from, when all are as far; else the usual step. */
  private nextStep(ids: readonly string[]): { dx: number; dy: number } {
    const usual = { dx: STEP, dy: STEP };
    const { copied } = this;
    if (!copied || copied.slide !== this.slideId || copied.to.length !== ids.length || !copied.to.every((id) => ids.includes(id))) return usual;
    const boxes = (some: readonly string[]) => some.map((id) => this.find([id])[0]).map((element) => (element ? this.boxOf(element) : null));
    const [from, to] = [boxes(copied.from), boxes(copied.to)];
    const [first, now] = [from[0], to[0]];
    if (!first || !now) return usual;
    const step = { dx: round(now.x - first.x), dy: round(now.y - first.y) };
    const together = to.every((box, i) => {
      const was = from[i];
      return box && was && Math.abs(box.x - was.x - step.dx) < 0.5 && Math.abs(box.y - was.y - step.dy) < 0.5;
    });
    if (!together || (step.dx === 0 && step.dy === 0)) return usual;
    // A step that would leave the slide altogether is not repeated: the copy would be made where nobody sees it.
    const { w, h } = this.s.deck.size;
    const seen = to.some((box) => box && box.x + step.dx < w && box.x + step.dx + box.w > 0 && box.y + step.dy < h && box.y + step.dy + box.h > 0);
    return seen ? step : usual;
  }

  flip(axis: "horizontal" | "vertical", ids: readonly string[] = this.chosen): void {
    this.transform(
      this.free(ids).map((e) => (axis === "horizontal" ? { id: e.id, flipH: !e.flipH } : { id: e.id, flipV: !e.flipV })),
    );
  }

  /** Turns each element by `degrees` clockwise. */
  rotateBy(degrees: number, ids: readonly string[] = this.chosen): void {
    this.s.glide(() => this.transform(this.free(ids).map((e) => ({ id: e.id, rotation: (((e.rotation ?? 0) + degrees) % 360 + 360) % 360 }))));
  }

  lock(locked: boolean, ids: readonly string[] = this.chosen): void {
    this.patch({ locked }, ids);
  }

  /**
   * Writes text an editor finished with, unless it is what the element already holds.
   * `slideId` is the slide the box was on when editing began: the person may have moved on since.
   * `join` makes it part of the step before it (a box just made and the first words typed in it are one step of undo).
   */
  setText(id: string, text: Text, slideId: string = this.slideId, join = false): void {
    const slide = this.s.deck.slides.find((candidate) => candidate.id === slideId);
    const element = slide && findElement(slide.elements, id);
    if (!element) return;
    const held = element.type === "text" ? element.text : element.type === "shape" ? element.text : element.type === "connector" ? element.label : null;
    if (held && JSON.stringify(held) === JSON.stringify(text)) return;
    const input = { slide: slideId, id, text };
    this.s.run(() => (join ? this.s.core.applyIntoLast("set_rich_text", input) : this.s.core.apply("set_rich_text", input)));
  }

  /** Makes a text box as tall as its words: part of the step before it (`join`, the one that wrote the words) or a step of its own. */
  setHeight(id: string, height: number, slideId: string = this.slideId, join = false): void {
    const input = { slide: slideId, patches: [{ id, patch: { h: height } }] };
    this.s.run(() => (join ? this.s.core.applyIntoLast("patch_elements", input) : this.s.core.apply("patch_elements", input)));
  }

  /** Finds and replaces across the deck; resolves to how many were replaced. */
  replaceAll(find: string, replace: string, options: { caseSensitive?: boolean; wholeWord?: boolean; includeNotes?: boolean } = {}): number {
    const done = this.s.run(() => this.s.core.apply("replace_all", { find, replace, ...options }));
    return done ? done.output.count : 0;
  }
}
