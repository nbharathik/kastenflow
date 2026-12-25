import { type JSX, Suspense, lazy, useCallback } from "react";

import { BrandDialog } from "../brand/BrandDialog.tsx";
import { IconsDialog } from "../icons-picker/IconsDialog.tsx";
import { ApplyTemplateDialog } from "../layouts/ApplyTemplateDialog.tsx";
import { LayoutManager } from "../layouts/LayoutManager.tsx";
import { SaveLayoutDialog } from "../layouts/SaveLayoutDialog.tsx";
import { SaveTemplateDialog } from "../layouts/SaveTemplateDialog.tsx";
import type { EditorSession } from "../session/session.ts";
import type { DialogName, EditorUi } from "../ui-state.ts";
import { BackgroundDialog } from "./BackgroundDialog.tsx";
import { CitationDialog } from "./CitationDialog.tsx";
import { CustomShowsDialog } from "./CustomShowsDialog.tsx";
import { EmbedDialog } from "./EmbedDialog.tsx";
import { EmojiDialog } from "./EmojiDialog.tsx";
import { FindDialog } from "./FindDialog.tsx";
import { LayoutsDialog } from "./LayoutsDialog.tsx";
import { LinkDialog } from "./LinkDialog.tsx";
import { VoiceDialog } from "./VoiceDialog.tsx";
import { KeepInkDialog } from "../keep-ink/KeepInkDialog.tsx";
import { ExportDialog } from "../export-dialog/ExportDialog.tsx";
import { ImportDialog } from "./ImportDialog.tsx";
import { ImportLayoutsDialog } from "./ImportLayoutsDialog.tsx";
import { InsertDialog } from "./InsertDialog.tsx";
import { MarkdownImportDialog } from "./MarkdownImportDialog.tsx";
import { HoldKeys } from "./hold-keys.tsx";
import { GuidesDialog } from "./GuidesDialog.tsx";
import { HeaderFooterDialog } from "./HeaderFooterDialog.tsx";
import { MasterDialog } from "./MasterDialog.tsx";
import { AboutDialog } from "./Notices.tsx";
import { PageDialog } from "./PageDialog.tsx";
import { PageSetupDialog } from "./PageSetupDialog.tsx";
import { PresentingDialog } from "./PresentingDialog.tsx";
import { RehearsalsDialog } from "./RehearsalsDialog.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { TableDialog } from "./TableDialog.tsx";
import { ThemeDialog } from "./ThemeDialog.tsx";
import { VideoDialog } from "./VideoDialog.tsx";
import { CodePictureDialog } from "../code-picture/CodePictureDialog.tsx";
import { DeckHistoryDialog } from "../history/DeckHistoryDialog.tsx";
import { FontsDialog } from "../fonts/FontsDialog.tsx";
import { AudioDialog } from "../media/AudioDialog.tsx";
import { MermaidDialog } from "../media/MermaidDialog.tsx";
import { SpellingDialog } from "../spelling/SpellingDialog.tsx";
import { LintDialog } from "../lint/LintDialog.tsx";
import { PreflightDialog } from "../preflight/PreflightDialog.tsx";
import { ReviewSourcesDialog } from "../sources/ReviewSourcesDialog.tsx";

/** The layout designer is a whole editor of its own and is opened rarely: it is loaded when first asked for (it also holds these dialogs again). */
const LayoutDesigner = lazy(() => import("../layouts/LayoutDesigner.tsx").then((module) => ({ default: module.LayoutDesigner })));
/** The scripts panel (code area, Run, the design and resume notes) is loaded when first asked for. */
const ScriptsDialog = lazy(() => import("../scripts/ScriptsDialog.tsx").then((module) => ({ default: module.ScriptsDialog })));
/** The numbers of a chart that follows a table, old beside new: loaded when asked for. */
const ChartChangesDialog = lazy(() => import("../chart-sheet/ChartChangesDialog.tsx").then((module) => ({ default: module.ChartChangesDialog })));
/** What was taken from a page, old beside new: loaded when asked for. */
const PageChangesDialog = lazy(() => import("../from-page/PageChangesDialog.tsx").then((module) => ({ default: module.PageChangesDialog })));
/** Slide from another deck… is loaded when first asked for. */
const ReuseDrawer = lazy(() => import("../reuse/ReuseDrawer.tsx").then((module) => ({ default: module.ReuseDrawer })));

/** The list of what steps out of the deck's look is loaded when first asked for. */
const MatchDialog = lazy(() => import("../match/MatchDialog.tsx").then((module) => ({ default: module.MatchDialog })));
/** The gallery of animations brings the player with it, so it is loaded when first asked for. */
const AnimationDialog = lazy(() => import("../animation/gallery/AnimationDialog.tsx").then((module) => ({ default: module.AnimationDialog })));
const AnimateThisDialog = lazy(() => import("../animation/AnimateThisDialog.tsx").then((module) => ({ default: module.AnimateThisDialog })));
const AnimationCodeDialog = lazy(() => import("../animation/code/AnimationCodeDialog.tsx").then((module) => ({ default: module.AnimationCodeDialog })));
const AnimationFilmDialog = lazy(() => import("../animation/code/AnimationFilmDialog.tsx").then((module) => ({ default: module.AnimationFilmDialog })));

/** The review of a new design is loaded when there is one to look at. */
const DesignReviewDialog = lazy(() => import("../design-review/DesignReviewDialog.tsx").then((module) => ({ default: module.DesignReviewDialog })));

export interface DialogSwitchProps {
  session: EditorSession;
  ui: EditorUi;
  dialog: DialogName | null;
}

/** The dialog that is open, if any: find and replace, layouts, theme, background, shortcuts. All of them are in this one file of the bundle, loaded when the first is opened. */
export function DialogSwitch({ session, ui, dialog }: DialogSwitchProps): JSX.Element | null {
  const onClose = useCallback(() => ui.openDialog(null), [ui]);
  const props = { session, ui, onClose };
  switch (dialog) {
    case "find":
      return <FindDialog session={session} ui={ui} />;
    case "layouts":
      return <LayoutsDialog {...props} />;
    case "theme":
      return <ThemeDialog {...props} />;
    case "background":
      return <BackgroundDialog {...props} />;
    case "shortcuts":
      return <ShortcutsDialog {...props} />;
    case "table":
      return <TableDialog {...props} />;
    case "link":
      return <LinkDialog {...props} />;
    case "page":
      return <PageSetupDialog {...props} />;
    case "insert-page":
      return <PageDialog {...props} />;
    case "insert":
      return <InsertDialog {...props} />;
    case "citation":
      return <CitationDialog {...props} />;
    case "emoji":
      return <EmojiDialog {...props} />;
    case "embed":
      return <EmbedDialog {...props} />;
    case "video":
      return <VideoDialog {...props} />;
    case "audio":
      return <AudioDialog {...props} />;
    case "mermaid":
      return <MermaidDialog {...props} />;
    case "fonts":
      return <FontsDialog {...props} />;
    case "spelling":
      return <SpellingDialog {...props} />;
    case "export":
      return <ExportDialog {...props} />;
    case "voice":
      return <VoiceDialog {...props} />;
    case "keep-ink":
      return <KeepInkDialog {...props} />;
    case "import":
      return <ImportDialog {...props} />;
    case "import-markdown":
      return <MarkdownImportDialog {...props} />;
    case "master":
      return <MasterDialog {...props} />;
    case "code-picture":
      return <CodePictureDialog {...props} />;
    case "animation":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <AnimationDialog {...props} />
        </Suspense>
      );
    case "animate-this":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <AnimateThisDialog {...props} />
        </Suspense>
      );
    case "animation-code":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <AnimationCodeDialog {...props} />
        </Suspense>
      );
    case "animation-film":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <AnimationFilmDialog {...props} />
        </Suspense>
      );
    case "deck-history":
      return <DeckHistoryDialog {...props} />;
    case "deck-scripts":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <ScriptsDialog {...props} />
        </Suspense>
      );
    case "chart-changes":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <ChartChangesDialog {...props} />
        </Suspense>
      );
    case "page-changes":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <PageChangesDialog {...props} />
        </Suspense>
      );
    case "design-review":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <DesignReviewDialog {...props} />
        </Suspense>
      );
    case "header-footer":
      return <HeaderFooterDialog {...props} />;
    case "guides":
      return <GuidesDialog {...props} />;
    case "presenting":
      return <PresentingDialog {...props} />;
    case "custom-shows":
      return <CustomShowsDialog {...props} />;
    case "lint":
      return <LintDialog {...props} />;
    case "about":
      return <AboutDialog {...props} />;
    case "layout-save":
      return <SaveLayoutDialog {...props} />;
    case "layouts-manage":
      return <LayoutManager {...props} />;
    case "import-layouts":
      return <ImportLayoutsDialog {...props} />;
    case "reuse-slides":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <ReuseDrawer {...props} />
        </Suspense>
      );
    case "rehearsals":
      return <RehearsalsDialog {...props} />;
    case "preflight":
      return <PreflightDialog {...props} />;
    case "review-sources":
      return <ReviewSourcesDialog {...props} />;
    case "layout-design":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <LayoutDesigner {...props} />
        </Suspense>
      );
    case "template-save":
      return <SaveTemplateDialog {...props} />;
    case "template-apply":
      return <ApplyTemplateDialog {...props} />;
    case "icons":
      return <IconsDialog {...props} />;
    case "brand":
      return <BrandDialog {...props} />;
    case "match-look":
      return (
        <Suspense fallback={<HoldKeys onClose={onClose} />}>
          <MatchDialog {...props} />
        </Suspense>
      );
    default:
      return null;
  }
}
