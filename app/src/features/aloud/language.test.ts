import { expect, it } from "vitest";

import { languageOf } from "./language";

it("tells a language by its letters", () => {
  expect(languageOf("今日は晴れです", "en")).toBe("ja");
  expect(languageOf("Привет, как дела", "en")).toBe("ru");
  expect(languageOf("வணக்கம் உலகம்", "en-GB")).toBe("ta");
});

it("tells a language by its commonest words", () => {
  expect(languageOf("Der Hund ist nicht im Haus, und das ist auch gut für die Katze.", "en")).toBe("de");
  expect(languageOf("The dog is not in the house and that is fine for the cat.", "de")).toBe("en");
});

it("keeps the computer's own where the text does not tell, or tells the same", () => {
  expect(languageOf("42", "fr")).toBe("fr");
  expect(languageOf("Milk, eggs", "sv")).toBe("sv");
  expect(languageOf("The dog is not in the house and that is fine.", "en-GB")).toBe("en-GB");
});
