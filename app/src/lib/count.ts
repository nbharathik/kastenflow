/** "1 change", "3 changes". */
export const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
