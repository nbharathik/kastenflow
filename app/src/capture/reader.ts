// The reader of typed thoughts, loaded once and then at hand without waiting.

export type Reader = typeof import("./understand");

let here: Reader | null = null;

/** The reader when it is loaded already. */
export const readerNow = (): Reader | null => here;

export const loadReader = async (): Promise<Reader> => (here ??= await import("./understand"));
