// slides-core in the browser: a typed engine over the WebAssembly build.

export { applyChanges } from "./changes.ts";
export { DeckEngine, builtInLayouts, builtInThemes, expandComposite, expansionCount, loadSlides, operationSpecs, pageSizes, readingOrder, slidesLoaded, supportedFormatVersion, warmUp, warmUpStep } from "./engine.ts";
export type { Applied, Listener, NewDeckOptions, OpSpec, SlideIdea } from "./engine.ts";
export { SlidesError } from "./errors.ts";
export { picturePaths } from "./export.ts";
export type { ExportOptions, ExportWarning, PptxExport } from "./export.ts";
export { importPptx, planImport, renamePictures, similarRuns } from "./import.ts";
export type { ImportMode, ImportOptions, ImportPlan, ImportReport, ImportWarning, ImportedPicture, ImportedPptx, KeptObject, PlannedOperation } from "./import.ts";
export type { LintOptions } from "./lint.ts";
export { deckPurposes, fontPairs, partKinds, readableAccent, tableFit, themeCards } from "./look.ts";
export type { FontPair, PartSpec, Purpose, TableFit } from "./look.ts";
export { draftStoryboard, pageBlocks, pageBody, pageFingerprint, pageFit, pageLink, pageMadeOf, pageParts, pageSection, pageSections } from "./pages.ts";
export type { PageFit, PageFitRequest, PagePart, StoryPage } from "./pages.ts";
export { cutPicture, plainPicture } from "./photo.ts";
export { citationOrder, closestReference, referenceList, referencesVersion, setReferences, subscribeReferences } from "./references.ts";
export { TalkMaker, isSpoken, talkPlan } from "./talk.ts";
export type { PictureSizes, TalkLook, TalkPage } from "./talk.ts";
export { UNTITLED } from "./untitled.ts";
export type * from "./generated/index.ts";
