import type { Writer } from "../types";

export const write: Writer = () => Promise.reject(new Error("Not written yet"));
