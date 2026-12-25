// The days as other languages say them: today, tomorrow and the days of the
// week in German, Dutch, French, Spanish, Portuguese and Italian. Only words
// that say a day and nothing else are here: no short forms, and not
// "segunda", which is also "second".
//
// The core knows the same words (`kasten_core::thought`, day_words.rs);
// `fixtures/days/thoughts.json` lists them for both.

/** Each line: the words that only join a day on ("am Montag"), then the days and what they are in English. */
const DAYS: readonly [joins: string, days: string][] = [
  // German.
  ["am", "heute=today montag=monday dienstag=tuesday mittwoch=wednesday donnerstag=thursday freitag=friday samstag=saturday sonnabend=saturday sonntag=sunday"],
  // German and Dutch.
  ["", "morgen=tomorrow"],
  // Dutch.
  ["op", "vandaag=today maandag=monday dinsdag=tuesday woensdag=wednesday donderdag=thursday vrijdag=friday zaterdag=saturday zondag=sunday"],
  // French.
  ["", "aujourd'hui=today demain=tomorrow lundi=monday mardi=tuesday mercredi=wednesday jeudi=thursday vendredi=friday samedi=saturday dimanche=sunday"],
  // Spanish.
  ["el", "hoy=today mañana=tomorrow lunes=monday martes=tuesday miércoles=wednesday miercoles=wednesday jueves=thursday viernes=friday"],
  // Spanish and Portuguese.
  ["el no", "sábado=saturday sabado=saturday domingo=sunday"],
  // Portuguese.
  ["na", "hoje=today amanhã=tomorrow amanha=tomorrow segunda-feira=monday terça-feira=tuesday terca-feira=tuesday quarta-feira=wednesday quinta-feira=thursday sexta-feira=friday"],
  // Italian.
  ["", "oggi=today domani=tomorrow lunedì=monday lunedi=monday martedì=tuesday martedi=tuesday mercoledì=wednesday mercoledi=wednesday giovedì=thursday giovedi=thursday venerdì=friday venerdi=friday sabato=saturday domenica=sunday"],
];
/** These are something else as often: the morning, or a person's name. They
 * are a day behind an `@` or with a time. */
const UNSURE = new Set(["morgen", "mañana", "sabato", "domingo", "domenica"]);
/** What a day after these words belongs to is not when to do it: "jeden Montag", "le lundi", "guten Morgen". */
const NOT_AFTER = new Set(
  [
    "jeden jeder jede immer seit bis nach vor ab von vom für und oder als wie nicht kein ist war es der die das den dem ein eine einen guten schönen diesen dieser letzten nächsten kommenden vergangenen gestern",
    "elke iedere sinds tot voor na van en of dan is was de het een goede goeie deze vorige volgende afgelopen komende gisteren",
    "le les ce chaque tous depuis jusqu'à à avant après de du des pour et ou que est c'est un une la bon hier",
    "los cada todos todas desde hasta antes después despues de del para por al a y o e ou que un una um uma la esta este pasado próximo proximo última próxima buen buena feliz ayer as os até ate depois da do dos à ao às aos é boa bom ontem",
    "il lo i ogni tutti dal al fino di per non è questo questa questi scorso prossimo prima dopo buon buona ieri",
  ]
    .join(" ")
    .split(" "),
);
/** "um 14:00", "à 14:00", "alle 14:00": behind a day, the "at" before its time. */
const AT = new Set(["um", "om", "à", "às", "alle"]);

const ENGLISH = new Map(
  DAYS.flatMap(([joins, days]) =>
    days.split(" ").map((day) => {
      const [word, english] = day.split("=") as [string, string];
      return [word, { english, joins: joins.split(" ") }] as const;
    }),
  ),
);

const plain = (word: string) => word.replace("’", "'");
const dayWord = (word: string | undefined) => (word === undefined ? undefined : ENGLISH.get(plain(word)));

/** The words of a phrase in small letters, with the days another language says in English. */
export function inEnglish(words: readonly string[]): string[] {
  return words.map((word, i) => dayWord(word)?.english ?? (AT.has(word) && dayWord(words[i - 1]) ? "at" : word));
}

/** How a phrase that begins with another language's day is read at the end of a line; null for any other phrase. */
export function foreignDay(phrase: string): { unsure: boolean; joins(word: string): boolean; notAfter(word: string): boolean } | null {
  const first = phrase.split(" ")[0]!;
  const found = dayWord(first);
  if (!found) return null;
  return {
    unsure: UNSURE.has(phrase),
    joins: (word) => found.joins.includes(word),
    // "Montag morgen 9:00" is a morning.
    notAfter: (word) => NOT_AFTER.has(word) || dayWord(word) !== undefined,
  };
}
