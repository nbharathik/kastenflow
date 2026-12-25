// The font files a PDF's text is written in: the app's own text font, one for code, and KaTeX's for formulas. They are the `.woff` copies,
// which a browser can unpack without help. A file is fetched only when a page has characters of its script.

import interLatin400 from "@fontsource/inter/files/inter-latin-400-normal.woff?url";
import interLatinExt400 from "@fontsource/inter/files/inter-latin-ext-400-normal.woff?url";
import interGreek400 from "@fontsource/inter/files/inter-greek-400-normal.woff?url";
import interCyrillic400 from "@fontsource/inter/files/inter-cyrillic-400-normal.woff?url";
import interCyrillicExt400 from "@fontsource/inter/files/inter-cyrillic-ext-400-normal.woff?url";
import interVietnamese400 from "@fontsource/inter/files/inter-vietnamese-400-normal.woff?url";
import interLatin400Italic from "@fontsource/inter/files/inter-latin-400-italic.woff?url";
import interLatinExt400Italic from "@fontsource/inter/files/inter-latin-ext-400-italic.woff?url";
import interGreek400Italic from "@fontsource/inter/files/inter-greek-400-italic.woff?url";
import interCyrillic400Italic from "@fontsource/inter/files/inter-cyrillic-400-italic.woff?url";
import interCyrillicExt400Italic from "@fontsource/inter/files/inter-cyrillic-ext-400-italic.woff?url";
import interVietnamese400Italic from "@fontsource/inter/files/inter-vietnamese-400-italic.woff?url";
import interLatin600 from "@fontsource/inter/files/inter-latin-600-normal.woff?url";
import interLatinExt600 from "@fontsource/inter/files/inter-latin-ext-600-normal.woff?url";
import interGreek600 from "@fontsource/inter/files/inter-greek-600-normal.woff?url";
import interCyrillic600 from "@fontsource/inter/files/inter-cyrillic-600-normal.woff?url";
import interCyrillicExt600 from "@fontsource/inter/files/inter-cyrillic-ext-600-normal.woff?url";
import interVietnamese600 from "@fontsource/inter/files/inter-vietnamese-600-normal.woff?url";
import interLatin600Italic from "@fontsource/inter/files/inter-latin-600-italic.woff?url";
import interLatinExt600Italic from "@fontsource/inter/files/inter-latin-ext-600-italic.woff?url";
import interGreek600Italic from "@fontsource/inter/files/inter-greek-600-italic.woff?url";
import interCyrillic600Italic from "@fontsource/inter/files/inter-cyrillic-600-italic.woff?url";
import interCyrillicExt600Italic from "@fontsource/inter/files/inter-cyrillic-ext-600-italic.woff?url";
import interVietnamese600Italic from "@fontsource/inter/files/inter-vietnamese-600-italic.woff?url";
import interLatin700 from "@fontsource/inter/files/inter-latin-700-normal.woff?url";
import interLatinExt700 from "@fontsource/inter/files/inter-latin-ext-700-normal.woff?url";
import interGreek700 from "@fontsource/inter/files/inter-greek-700-normal.woff?url";
import interCyrillic700 from "@fontsource/inter/files/inter-cyrillic-700-normal.woff?url";
import interCyrillicExt700 from "@fontsource/inter/files/inter-cyrillic-ext-700-normal.woff?url";
import interVietnamese700 from "@fontsource/inter/files/inter-vietnamese-700-normal.woff?url";
import interLatin700Italic from "@fontsource/inter/files/inter-latin-700-italic.woff?url";
import interLatinExt700Italic from "@fontsource/inter/files/inter-latin-ext-700-italic.woff?url";
import interGreek700Italic from "@fontsource/inter/files/inter-greek-700-italic.woff?url";
import interCyrillic700Italic from "@fontsource/inter/files/inter-cyrillic-700-italic.woff?url";
import interCyrillicExt700Italic from "@fontsource/inter/files/inter-cyrillic-ext-700-italic.woff?url";
import interVietnamese700Italic from "@fontsource/inter/files/inter-vietnamese-700-italic.woff?url";
import robotoMonoLatin400 from "@fontsource/roboto-mono/files/roboto-mono-latin-400-normal.woff?url";
import robotoMonoLatinExt400 from "@fontsource/roboto-mono/files/roboto-mono-latin-ext-400-normal.woff?url";
import robotoMonoGreek400 from "@fontsource/roboto-mono/files/roboto-mono-greek-400-normal.woff?url";
import robotoMonoCyrillic400 from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-400-normal.woff?url";
import robotoMonoCyrillicExt400 from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-ext-400-normal.woff?url";
import robotoMonoVietnamese400 from "@fontsource/roboto-mono/files/roboto-mono-vietnamese-400-normal.woff?url";
import robotoMonoLatin400Italic from "@fontsource/roboto-mono/files/roboto-mono-latin-400-italic.woff?url";
import robotoMonoLatinExt400Italic from "@fontsource/roboto-mono/files/roboto-mono-latin-ext-400-italic.woff?url";
import robotoMonoGreek400Italic from "@fontsource/roboto-mono/files/roboto-mono-greek-400-italic.woff?url";
import robotoMonoCyrillic400Italic from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-400-italic.woff?url";
import robotoMonoCyrillicExt400Italic from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-ext-400-italic.woff?url";
import robotoMonoVietnamese400Italic from "@fontsource/roboto-mono/files/roboto-mono-vietnamese-400-italic.woff?url";
import robotoMonoLatin700 from "@fontsource/roboto-mono/files/roboto-mono-latin-700-normal.woff?url";
import robotoMonoLatinExt700 from "@fontsource/roboto-mono/files/roboto-mono-latin-ext-700-normal.woff?url";
import robotoMonoGreek700 from "@fontsource/roboto-mono/files/roboto-mono-greek-700-normal.woff?url";
import robotoMonoCyrillic700 from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-700-normal.woff?url";
import robotoMonoCyrillicExt700 from "@fontsource/roboto-mono/files/roboto-mono-cyrillic-ext-700-normal.woff?url";
import robotoMonoVietnamese700 from "@fontsource/roboto-mono/files/roboto-mono-vietnamese-700-normal.woff?url";
import katexAMSRegular from "katex/dist/fonts/KaTeX_AMS-Regular.woff?url";
import katexCaligraphicRegular from "katex/dist/fonts/KaTeX_Caligraphic-Regular.woff?url";
import katexCaligraphicBold from "katex/dist/fonts/KaTeX_Caligraphic-Bold.woff?url";
import katexFrakturRegular from "katex/dist/fonts/KaTeX_Fraktur-Regular.woff?url";
import katexFrakturBold from "katex/dist/fonts/KaTeX_Fraktur-Bold.woff?url";
import katexMainRegular from "katex/dist/fonts/KaTeX_Main-Regular.woff?url";
import katexMainItalic from "katex/dist/fonts/KaTeX_Main-Italic.woff?url";
import katexMainBold from "katex/dist/fonts/KaTeX_Main-Bold.woff?url";
import katexMainBoldItalic from "katex/dist/fonts/KaTeX_Main-BoldItalic.woff?url";
import katexMathItalic from "katex/dist/fonts/KaTeX_Math-Italic.woff?url";
import katexMathBoldItalic from "katex/dist/fonts/KaTeX_Math-BoldItalic.woff?url";
import katexSansSerifRegular from "katex/dist/fonts/KaTeX_SansSerif-Regular.woff?url";
import katexSansSerifItalic from "katex/dist/fonts/KaTeX_SansSerif-Italic.woff?url";
import katexSansSerifBold from "katex/dist/fonts/KaTeX_SansSerif-Bold.woff?url";
import katexScriptRegular from "katex/dist/fonts/KaTeX_Script-Regular.woff?url";
import katexSize1Regular from "katex/dist/fonts/KaTeX_Size1-Regular.woff?url";
import katexSize2Regular from "katex/dist/fonts/KaTeX_Size2-Regular.woff?url";
import katexSize3Regular from "katex/dist/fonts/KaTeX_Size3-Regular.woff?url";
import katexSize4Regular from "katex/dist/fonts/KaTeX_Size4-Regular.woff?url";
import katexTypewriterRegular from "katex/dist/fonts/KaTeX_Typewriter-Regular.woff?url";

/** One cut of a font. `files` hold its scripts: Latin, more Latin, Greek, Cyrillic, more Cyrillic, Vietnamese; KaTeX's have one for all. */
export interface Face {
  family: string;
  weight: number;
  italic: boolean;
  files: readonly string[];
}

export const FACES: readonly Face[] = [
  { family: "Inter", weight: 400, italic: false, files: [interLatin400, interLatinExt400, interGreek400, interCyrillic400, interCyrillicExt400, interVietnamese400] },
  { family: "Inter", weight: 400, italic: true, files: [interLatin400Italic, interLatinExt400Italic, interGreek400Italic, interCyrillic400Italic, interCyrillicExt400Italic, interVietnamese400Italic] },
  { family: "Inter", weight: 600, italic: false, files: [interLatin600, interLatinExt600, interGreek600, interCyrillic600, interCyrillicExt600, interVietnamese600] },
  { family: "Inter", weight: 600, italic: true, files: [interLatin600Italic, interLatinExt600Italic, interGreek600Italic, interCyrillic600Italic, interCyrillicExt600Italic, interVietnamese600Italic] },
  { family: "Inter", weight: 700, italic: false, files: [interLatin700, interLatinExt700, interGreek700, interCyrillic700, interCyrillicExt700, interVietnamese700] },
  { family: "Inter", weight: 700, italic: true, files: [interLatin700Italic, interLatinExt700Italic, interGreek700Italic, interCyrillic700Italic, interCyrillicExt700Italic, interVietnamese700Italic] },
  { family: "Roboto Mono", weight: 400, italic: false, files: [robotoMonoLatin400, robotoMonoLatinExt400, robotoMonoGreek400, robotoMonoCyrillic400, robotoMonoCyrillicExt400, robotoMonoVietnamese400] },
  { family: "Roboto Mono", weight: 400, italic: true, files: [robotoMonoLatin400Italic, robotoMonoLatinExt400Italic, robotoMonoGreek400Italic, robotoMonoCyrillic400Italic, robotoMonoCyrillicExt400Italic, robotoMonoVietnamese400Italic] },
  { family: "Roboto Mono", weight: 700, italic: false, files: [robotoMonoLatin700, robotoMonoLatinExt700, robotoMonoGreek700, robotoMonoCyrillic700, robotoMonoCyrillicExt700, robotoMonoVietnamese700] },
  { family: "KaTeX_AMS", weight: 400, italic: false, files: [katexAMSRegular] },
  { family: "KaTeX_Caligraphic", weight: 400, italic: false, files: [katexCaligraphicRegular] },
  { family: "KaTeX_Caligraphic", weight: 700, italic: false, files: [katexCaligraphicBold] },
  { family: "KaTeX_Fraktur", weight: 400, italic: false, files: [katexFrakturRegular] },
  { family: "KaTeX_Fraktur", weight: 700, italic: false, files: [katexFrakturBold] },
  { family: "KaTeX_Main", weight: 400, italic: false, files: [katexMainRegular] },
  { family: "KaTeX_Main", weight: 400, italic: true, files: [katexMainItalic] },
  { family: "KaTeX_Main", weight: 700, italic: false, files: [katexMainBold] },
  { family: "KaTeX_Main", weight: 700, italic: true, files: [katexMainBoldItalic] },
  { family: "KaTeX_Math", weight: 400, italic: true, files: [katexMathItalic] },
  { family: "KaTeX_Math", weight: 700, italic: true, files: [katexMathBoldItalic] },
  { family: "KaTeX_SansSerif", weight: 400, italic: false, files: [katexSansSerifRegular] },
  { family: "KaTeX_SansSerif", weight: 400, italic: true, files: [katexSansSerifItalic] },
  { family: "KaTeX_SansSerif", weight: 700, italic: false, files: [katexSansSerifBold] },
  { family: "KaTeX_Script", weight: 400, italic: false, files: [katexScriptRegular] },
  { family: "KaTeX_Size1", weight: 400, italic: false, files: [katexSize1Regular] },
  { family: "KaTeX_Size2", weight: 400, italic: false, files: [katexSize2Regular] },
  { family: "KaTeX_Size3", weight: 400, italic: false, files: [katexSize3Regular] },
  { family: "KaTeX_Size4", weight: 400, italic: false, files: [katexSize4Regular] },
  { family: "KaTeX_Typewriter", weight: 400, italic: false, files: [katexTypewriterRegular] },
];
