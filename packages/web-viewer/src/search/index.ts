// The viewer's own search index: words to notes, small enough to keep on a
// phone for ten thousand notes. Most of it is one sorted list of words with
// packed numbers behind it, which is saved and opened as it is; what changed
// since lies in a map beside it until the two are joined.

import { nearly, wordsOf } from "./words";

/** Where in a note a word stands decides how much it counts. */
const BODY = 0;
const OFTEN = 1;
const HEADING = 2;
const TITLE = 3;
const WEIGHT = [1, 2, 6, 14];

export interface Doc {
  path: string;
  title: string;
  headings: readonly string[];
  body: string;
}

export interface Hit {
  path: string;
  score: number;
}

/** What is saved: plain texts and packed numbers. */
export interface Saved {
  version: number;
  paths: string[];
  /** The words, sorted, one to a line. */
  words: string;
  /** Where each word's notes start in `posts`; one more than there are words. */
  starts: Uint32Array<ArrayBuffer>;
  /** A note's number times four, plus where in it the word stands. */
  posts: Uint32Array<ArrayBuffer>;
}

const VERSION = 1;
/** Fewer hits than this, and words that are nearly the asked one are looked for too. */
const FEW = 5;
const less = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export class SearchIndex {
  private paths: (string | null)[] = [];
  private readonly numbers = new Map<string, number>();
  private words: string[] = [];
  private starts = new Uint32Array(1);
  private posts = new Uint32Array(0);
  private fresh = new Map<string, number[]>();
  private freshPosts = 0;
  private dead = 0;

  static from(saved: Saved | undefined): SearchIndex | null {
    if (saved?.version !== VERSION) return null;
    const index = new SearchIndex();
    index.paths = saved.paths;
    index.words = saved.words === "" ? [] : saved.words.split("\n");
    index.starts = saved.starts;
    index.posts = saved.posts;
    if (index.starts.length !== index.words.length + 1) return null;
    saved.paths.forEach((path, i) => index.numbers.set(path, i));
    return index;
  }

  get size(): number {
    return this.numbers.size;
  }

  has(path: string): boolean {
    return this.numbers.has(path);
  }

  add(doc: Doc): void {
    this.remove(doc.path);
    const number = this.paths.length;
    this.paths.push(doc.path);
    this.numbers.set(doc.path, number);
    const places = new Map<string, number>();
    for (const word of wordsOf(doc.body)) places.set(word, places.has(word) ? OFTEN : BODY);
    for (const heading of doc.headings) for (const word of wordsOf(heading)) places.set(word, HEADING);
    for (const word of wordsOf(doc.title)) places.set(word, TITLE);
    for (const [word, place] of places) {
      const list = this.fresh.get(word);
      if (list) list.push(number * 4 + place);
      else this.fresh.set(word, [number * 4 + place]);
    }
    this.freshPosts += places.size;
  }

  remove(path: string): void {
    const number = this.numbers.get(path);
    if (number === undefined) return;
    this.numbers.delete(path);
    this.paths[number] = null;
    this.dead++;
  }

  /** Whether enough has changed that joining is worth its time. */
  get loose(): boolean {
    return this.freshPosts > 60_000 || this.dead > 500;
  }

  /** Joins what changed into the sorted list, leaving out notes that are gone. */
  join(): void {
    if (this.freshPosts === 0 && this.dead === 0) return;
    const renumbered = new Uint32Array(this.paths.length);
    const paths: string[] = [];
    this.paths.forEach((path, i) => {
      if (path !== null) renumbered[i] = paths.push(path) - 1;
    });
    const added = [...this.fresh.keys()].sort(less);
    const words: string[] = [];
    const starts: number[] = [0];
    const posts = new Uint32Array(this.posts.length + this.freshPosts);
    let end = 0;
    const take = (post: number) => {
      const number = post >>> 2;
      if (this.paths[number] !== null) posts[end++] = renumbered[number]! * 4 + (post & 3);
    };
    let i = 0;
    let j = 0;
    while (i < this.words.length || j < added.length) {
      const old = this.words[i];
      const next = added[j];
      const word = next === undefined || (old !== undefined && old <= next) ? old! : next;
      const before = end;
      if (word === old) {
        for (let k = this.starts[i]!; k < this.starts[i + 1]!; k++) take(this.posts[k]!);
        i++;
      }
      if (word === next) {
        for (const post of this.fresh.get(word)!) take(post);
        j++;
      }
      if (end > before) {
        words.push(word);
        starts.push(end);
      }
    }
    this.words = words;
    this.starts = Uint32Array.from(starts);
    this.posts = posts.slice(0, end);
    this.paths = paths;
    this.numbers.clear();
    paths.forEach((path, n) => this.numbers.set(path, n));
    this.fresh = new Map();
    this.freshPosts = 0;
    this.dead = 0;
  }

  save(): Saved {
    this.join();
    return { version: VERSION, paths: this.paths as string[], words: this.words.join("\n"), starts: this.starts, posts: this.posts };
  }

  /** The notes that hold every word of `query`, each word also as the start of a longer one, the best first. */
  search(query: string): Hit[] {
    const asked = [...new Set(wordsOf(query))].slice(0, 12);
    if (asked.length === 0) return [];
    const exact = this.all(asked.map((word) => this.starting(word)));
    if (exact.size >= FEW) return this.ranked(exact);
    // A slip of the finger: each word may also be one that is nearly it.
    const near = this.all(asked.map((word) => this.near(word)));
    for (const [number, score] of exact) near.set(number, score + (near.get(number) ?? 0));
    return this.ranked(near);
  }

  private ranked(scores: Map<number, number>): Hit[] {
    const hits: Hit[] = [];
    for (const [number, score] of scores) {
      const path = this.paths[number];
      if (path) hits.push({ path, score });
    }
    return hits.sort((a, b) => b.score - a.score || less(a.path, b.path));
  }

  /** The notes every list names, their scores added. */
  private all(lists: Map<number, number>[]): Map<number, number> {
    const [first, ...rest] = lists.sort((a, b) => a.size - b.size);
    const out = new Map<number, number>();
    for (const [number, score] of first!) {
      let sum = score;
      for (const list of rest) {
        const more = list.get(number);
        if (more === undefined) {
          sum = -1;
          break;
        }
        sum += more;
      }
      if (sum >= 0) out.set(number, sum);
    }
    return out;
  }

  private starting(word: string): Map<number, number> {
    const out = new Map<number, number>();
    for (let i = this.firstAt(word); i < this.words.length && this.words[i]!.startsWith(word); i++) this.count(out, i, this.words[i] === word ? 1 : 0.6);
    for (const [fresh, posts] of this.fresh) if (fresh.startsWith(word)) this.add1(out, posts, fresh === word ? 1 : 0.6);
    return out;
  }

  private near(word: string): Map<number, number> {
    const out = this.starting(word);
    const slips = word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0;
    if (slips === 0) return out;
    // People seldom miss a word's first letter; when they do, its second is right.
    const close = (other: string) => other.length >= word.length - slips && (other[0] === word[0] || other[1] === word[1] || other[0] === word[1]) && !other.startsWith(word) && nearly(word, other, slips);
    this.words.forEach((other, i) => {
      if (close(other)) this.count(out, i, 0.25);
    });
    for (const [other, posts] of this.fresh) if (close(other)) this.add1(out, posts, 0.25);
    return out;
  }

  private count(out: Map<number, number>, i: number, share: number): void {
    this.add1(out, this.posts.subarray(this.starts[i]!, this.starts[i + 1]!), share);
  }

  private add1(out: Map<number, number>, posts: ArrayLike<number>, share: number): void {
    // A word that few notes hold says more about the one that does.
    const rare = 1 + Math.log((this.numbers.size + 1) / (posts.length + 1));
    for (let k = 0; k < posts.length; k++) {
      const number = posts[k]! >>> 2;
      if (this.paths[number] === null) continue;
      const score = WEIGHT[posts[k]! & 3]! * share * Math.max(rare, 0.2);
      const known = out.get(number);
      if (known === undefined || known < score) out.set(number, score);
    }
  }

  private firstAt(word: string): number {
    let low = 0;
    let high = this.words.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.words[middle]! < word) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
