// Whether the app's window draws its own frame. On Windows it does: the row of
// tabs is the top of the window, with the buttons to minimize, maximize and
// close at its right end (WindowButtons.tsx), and no bar above it says the
// tab's name once more. macOS and Linux keep the system's bar. The other side
// of this is `build_main` in src-tauri/src/popups.rs: the two go together.

import { inWindow } from "../../lib/api";

const previewed = () => import.meta.env.DEV && new URLSearchParams(location.search).get("frame") === "own";

export const ownFrame = (): boolean => (inWindow() && /windows/i.test(navigator.userAgent)) || previewed();
