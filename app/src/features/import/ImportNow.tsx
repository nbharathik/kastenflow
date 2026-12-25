// The line of an import under way (ImportStatus): its code comes after the window's first frame.

import { laterPart } from "../../lib/later";

export const ImportStatus = laterPart(() => import("./ImportStatus").then((m) => m.ImportStatus));
