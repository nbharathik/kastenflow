//! The days as other languages say them: today, tomorrow and the days of the
//! week in German, Dutch, French, Spanish, Portuguese and Italian. Only words
//! that say a day and nothing else are here: no short forms, and not
//! "segunda", which is also "second".
//!
//! The app knows the same words (`app/src/lib/thought-day-words.ts`);
//! `fixtures/days/thoughts.json` lists them for both.

/// Each line: the words that only join a day on ("am Montag"), then the days
/// and what they are in English.
const DAYS: [(&str, &str); 8] = [
    // German.
    (
        "am",
        "heute=today montag=monday dienstag=tuesday mittwoch=wednesday \
         donnerstag=thursday freitag=friday samstag=saturday sonnabend=saturday \
         sonntag=sunday",
    ),
    // German and Dutch.
    ("", "morgen=tomorrow"),
    // Dutch.
    (
        "op",
        "vandaag=today maandag=monday dinsdag=tuesday woensdag=wednesday \
         donderdag=thursday vrijdag=friday zaterdag=saturday zondag=sunday",
    ),
    // French.
    (
        "",
        "aujourd'hui=today demain=tomorrow lundi=monday mardi=tuesday \
         mercredi=wednesday jeudi=thursday vendredi=friday samedi=saturday \
         dimanche=sunday",
    ),
    // Spanish.
    (
        "el",
        "hoy=today mañana=tomorrow lunes=monday martes=tuesday \
         miércoles=wednesday miercoles=wednesday jueves=thursday viernes=friday",
    ),
    // Spanish and Portuguese.
    ("el no", "sábado=saturday sabado=saturday domingo=sunday"),
    // Portuguese.
    (
        "na",
        "hoje=today amanhã=tomorrow amanha=tomorrow segunda-feira=monday \
         terça-feira=tuesday terca-feira=tuesday quarta-feira=wednesday \
         quinta-feira=thursday sexta-feira=friday",
    ),
    // Italian.
    (
        "",
        "oggi=today domani=tomorrow lunedì=monday lunedi=monday martedì=tuesday \
         martedi=tuesday mercoledì=wednesday mercoledi=wednesday giovedì=thursday \
         giovedi=thursday venerdì=friday venerdi=friday sabato=saturday \
         domenica=sunday",
    ),
];
/// These are something else as often: the morning, or a person's name. They
/// are a day behind an `@` or with a time.
const UNSURE: [&str; 5] = ["morgen", "mañana", "sabato", "domingo", "domenica"];
/// What a day after these words belongs to is not when to do it: "jeden
/// Montag", "le lundi", "guten Morgen".
const NOT_AFTER: &str = "jeden jeder jede immer seit bis nach vor ab von vom für und oder als wie \
    nicht kein ist war es der die das den dem ein eine einen guten schönen \
    diesen dieser letzten nächsten kommenden vergangenen gestern elke iedere \
    sinds tot voor na van en of dan is was de het een goede goeie deze vorige \
    volgende afgelopen komende gisteren le les ce chaque tous depuis jusqu'à à \
    avant après du des pour et ou que est c'est un une la bon hier los cada \
    todos todas desde hasta antes después despues del para por al a y o e una \
    um uma esta este pasado próximo proximo última próxima buen buena feliz \
    ayer as os até ate depois da do dos ao às aos é boa bom ontem il lo i ogni \
    tutti dal fino di per non è questo questa questi scorso prossimo prima \
    dopo buon buona ieri";
/// "um 14:00", "à 14:00", "alle 14:00": behind a day, the "at" before its time.
const AT: [&str; 5] = ["um", "om", "à", "às", "alle"];

/// What the day `word` is in English, and the words that join it on.
fn day_word(word: &str) -> Option<(&'static str, &'static str)> {
    let word = word.replacen('’', "'", 1);
    DAYS.iter().find_map(|(joins, days)| {
        days.split_whitespace()
            .filter_map(|day| day.split_once('='))
            .find(|(foreign, _)| *foreign == word)
            .map(|(_, english)| (english, *joins))
    })
}

/// The words of a phrase in small letters, with the days another language says
/// in English.
pub(super) fn in_english<'a>(words: &[&'a str]) -> Vec<&'a str> {
    let day = |i: usize| day_word(words[i]).map(|(english, _)| english);
    (0..words.len())
        .map(|i| match day(i) {
            Some(english) => english,
            None if i > 0 && AT.contains(&words[i]) && day(i - 1).is_some() => "at",
            None => words[i],
        })
        .collect()
}

/// How a phrase that begins with another language's day is read at the end of
/// a line.
pub(super) struct ForeignDay {
    /// Said without a mark, it is words as often as a day.
    pub unsure: bool,
    joins: &'static str,
}

impl ForeignDay {
    /// None for any other phrase.
    pub fn of(phrase: &str) -> Option<ForeignDay> {
        let (_, joins) = day_word(phrase.split(' ').next()?)?;
        Some(ForeignDay {
            unsure: UNSURE.contains(&phrase),
            joins,
        })
    }

    pub fn joins(&self, word: &str) -> bool {
        self.joins.split(' ').any(|w| w == word)
    }

    /// "Montag morgen 9:00" is a morning.
    pub fn not_after(word: &str) -> bool {
        NOT_AFTER.split_whitespace().any(|w| w == word) || day_word(word).is_some()
    }
}
