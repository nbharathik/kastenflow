/** Whether a folder is among what was dropped. A webview lists a folder among the dropped files too, as one that cannot be read, so
 * whatever keeps files asks this first and leaves the drop to Import (shell/file-drops.ts). */
export const holdsFolder = (data: DataTransfer | null): boolean => [...(data?.items ?? [])].some((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory);
