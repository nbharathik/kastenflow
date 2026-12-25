// The clips on their way to Kasten. Each is kept in the browser before it is
// sent and goes only when Kasten has it, or when the person takes it out: an app
// that is closed, a browser that stops its extensions or a popup that goes away
// loses nothing. Every clip, and every word on how one went, has a key of its
// own, so two at once never write over each other.
/** The most that is kept: Chrome gave an extension 5 MB until version 114, and the pairing needs room too. */
export const MOST_CLIPS = 20;
export const MOST_BYTES = 4_000_000;
export const FULL = `This browser keeps up to ${MOST_CLIPS} clips (4 MB) for KastenFlow, and there is no room for this one. Open KastenFlow, then send it again.`;
const CLIP = "clip:";
const RESULT = "said:";
/** The most results kept for a popup that is never opened. */
const MOST_RESULTS = 20;
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
/** What did not go in with `built`, in words. */
function noteOf(built, whole) {
    if (built.cut)
        return "The page was big, so only the start of its text went.";
    if (built.plain)
        return "The page was big, so only its plain text went.";
    return whole && built.kept === "link" ? "Only its link went: the page's text could not be read." : "";
}
/** `whole` says that the page itself was asked for, not only its link. */
export const makeClip = (built, whole = false) => ({ id: crypto.randomUUID(), at: Date.now(), request: built.request, note: noteOf(built, whole), part: built.kept === "selection" || built.kept === "picture" });
export const titleOf = (clip) => clip.request.title?.trim() || clip.request.url;
/** A clip as it was kept, or null for anything else that is found there. */
function readClip(value) {
    if (!value || typeof value !== "object")
        return null;
    const { id, at, request, note, part, why, held, slow } = value;
    if (typeof id !== "string" || typeof at !== "number" || !request || typeof request !== "object" || typeof request.url !== "string")
        return null;
    return {
        id,
        at,
        request: request,
        note: typeof note === "string" ? note : "",
        part: part === true,
        ...(typeof why === "string" ? { why } : {}),
        ...(held === "saved" || held === "refused" ? { held } : {}),
        ...(slow === true ? { slow } : {}),
    };
}
const everything = (storage) => storage.all().catch(() => ({}));
/** The clips that wait, the oldest first. */
export async function waitingClips(storage) {
    const all = await everything(storage);
    const clips = Object.keys(all).flatMap((key) => (key.startsWith(CLIP) ? (readClip(all[key]) ?? []) : []));
    return clips.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
/** Keeps `clip` until it is sent. False when there is no room for it. */
export async function keepClip(storage, clip) {
    const waiting = await waitingClips(storage);
    if (waiting.length >= MOST_CLIPS || waiting.reduce((sum, one) => sum + bytes(one), bytes(clip)) > MOST_BYTES)
        return false;
    // Two of the same millisecond, or one after the clock was set back, still go in the order they were made.
    const last = waiting.at(-1)?.at ?? -Infinity;
    try {
        await storage.set({ [CLIP + clip.id]: { ...clip, at: Math.max(clip.at, last + 1) } });
        return true;
    }
    catch {
        return false;
    }
}
/** Changes a clip that waits; one that was taken out meanwhile stays out. */
export async function changeClip(storage, id, change) {
    const clip = readClip((await storage.get([CLIP + id]).catch(() => ({})))[CLIP + id]);
    if (clip)
        await storage.set({ [CLIP + id]: change(clip) }).catch(() => { });
}
export const dropClip = (storage, id) => storage.remove([CLIP + id]).catch(() => { });
/** Keeps how the clip `id` went, for the next time the popup opens. */
export async function tell(storage, id, ok, text) {
    const result = { id, ok, text, at: Date.now() };
    await storage.set({ [RESULT + id]: result }).catch(() => { });
    const old = (await results(storage)).slice(MOST_RESULTS);
    if (old.length > 0)
        await storage.remove(old.map(([key]) => key)).catch(() => { });
}
/** The results that are kept with their keys, the latest first. */
async function results(storage) {
    const all = await everything(storage);
    return Object.keys(all)
        .flatMap((key) => {
        const value = all[key];
        // "lastResult" is what an earlier version kept.
        if (!(key.startsWith(RESULT) || key === "lastResult") || typeof value?.text !== "string")
            return [];
        return [[key, { id: key.slice(RESULT.length), ok: value.ok === true, text: value.text, at: Number(value.at) || 0 }]];
    })
        .sort(([, a], [, b]) => b.at - a.at);
}
/** Takes the results out, to be said now, the latest first. Those of the clips in `but` are left. */
export async function takeResults(storage, but) {
    const found = (await results(storage)).filter(([, { id }]) => !but.has(id));
    if (found.length > 0)
        await storage.remove(found.map(([key]) => key)).catch(() => { });
    return found.map(([, result]) => result);
}
/** Takes out how the clip `id` went, in words; null when nothing is kept of it. */
export async function takeResult(storage, id) {
    const key = RESULT + id;
    const kept = (await storage.get([key]).catch(() => ({})))[key];
    if (kept)
        await storage.remove([key]).catch(() => { });
    return typeof kept?.text === "string" ? kept.text : null;
}
