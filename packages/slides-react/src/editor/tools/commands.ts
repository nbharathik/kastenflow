// The commands of the tools that help with a slide, each kept in the folder of its tool.

import { chartSheetCommands } from "../chart-sheet/commands.ts";
import type { Command } from "../commands/types.ts";
import { fromPageCommands } from "../from-page/commands.ts";
import { growCommands } from "../grow/commands.ts";
import { matchCommands } from "../match/commands.ts";
import { reuseCommands } from "../reuse/commands.ts";
import { tidyCommands } from "../tidy/commands.ts";

export const toolCommands: Command[] = [...reuseCommands, ...fromPageCommands, ...chartSheetCommands, ...tidyCommands, ...matchCommands, ...growCommands];
