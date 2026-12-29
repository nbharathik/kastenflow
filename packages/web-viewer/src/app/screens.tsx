// Which screen a route shows.

import { CaptureScreen } from "./CaptureScreen";
import { FileScreen } from "./FileScreen";
import { DayScreen, JournalScreen } from "./JournalScreen";
import { FolderScreen, ListScreen, NotesScreen, TagScreen } from "./NotesScreen";
import { NoteScreen } from "./NoteScreen";
import type { Route } from "./routes";
import { SearchScreen } from "./SearchScreen";
import { SettingsScreen } from "./SettingsScreen";
import { TasksScreen } from "./TasksScreen";

export function ScreenOf({ route, shown }: { route: Route; shown: boolean }) {
  switch (route.at) {
    case "capture":
      return <CaptureScreen shown={shown} />;
    case "notes":
      return <NotesScreen />;
    case "journal":
      return <JournalScreen />;
    case "tasks":
      return <TasksScreen />;
    case "search":
      return <SearchScreen shown={shown} />;
    case "settings":
      return <SettingsScreen />;
    case "list":
      return <ListScreen id={route.id} />;
    case "folder":
      return <FolderScreen id={route.id} />;
    case "tag":
      return <TagScreen id={route.id} />;
    case "day":
      return <DayScreen id={route.id} />;
    case "note":
      return <NoteScreen id={route.id} heading={route.heading ?? ""} shown={shown} />;
    case "file":
      return <FileScreen id={route.id} />;
  }
}
