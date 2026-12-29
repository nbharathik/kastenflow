// What a beat read again is mostly what was there. Then the old value stays, and
// nobody who shows it draws anything: an open window that nobody touches does nothing.

/** `old` when `next` says exactly the same (compared as JSON), else `next`. For small answers from the core, not for lists of notes. */
export function keepSame<T>(old: T, next: T): T {
  return old === next || JSON.stringify(old) === JSON.stringify(next) ? old : next;
}
