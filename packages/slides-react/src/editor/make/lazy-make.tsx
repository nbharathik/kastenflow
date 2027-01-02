import type { JSX } from "react";

import { HoldKeys } from "../dialogs/hold-keys.tsx";
import type { DialogProps } from "../dialogs/types.ts";
import { lazyPart } from "../lazy.tsx";

/** What is typed before the window is there is the window's. */
const Waiting = ({ onClose }: DialogProps): JSX.Element => <HoldKeys onClose={onClose} />;

/** The window something new is made in: a file of its own, loaded with the dialogs when the editor is idle. */
export const Make = lazyPart<DialogProps>(() => import("./MakeDialog.tsx").then((module) => module.MakeDialog), Waiting);
