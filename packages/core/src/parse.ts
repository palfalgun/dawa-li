import { SLOTS, type Food, type Purpose, type Slot } from "./types";
import type { Pack } from "./packs/types";
import { findKey, findPhrase, norm } from "./text";

/*
 * Turns what the medicine giver says about ONE medicine into doses.
 *
 *   "Sugar ki goli, subah aur raat ek ek, khane ke baad. Ek mahine ki dawa hai."
 *   "1-0-1 after food"        "BD"        "din mein teen baar"        "raat ko aadhi goli"
 *
 * It is rules, not an AI model, so the same words always give the same plan. Whatever it
 * understands is read back aloud and must be confirmed before anything is saved.
 */

export interface ParsedDose {
  doses: Record<Slot, number>;
  /**
   * The number of tablets, when one was said: 2 for "roz do goli". Null when none was said.
   * Kept so that asking "when?" afterwards does not turn two tablets into one.
   */
  each: number | null;
  food: Food;
  /** Days of supply, if said. */
  days: number | null;
  /**
   * The words that say this medicine is not taken every day ("hafte mein ek baar", "SOS"),
   * or null. A plan only holds doses for every day, so such a medicine must be left out,
   * never turned into a daily one.
   */
  notDaily: string | null;
  purpose: Purpose | null;
  /** What the page still has to ask. */
  uncertain: Array<"time">;
  /** Which rule understood it, for the log and the tests. */
  via: "shorthand" | "abbreviation" | "times" | "slots" | "none";
  /**
   * True when the words take something back ("subah ek goli, nahi nahi, do goli"), or carry
   * two medicines at once (two purposes, both "before food" and "after food", or the same
   * time of day twice). The page must ask again. It must never guess which half was meant.
   */
  unclear: boolean;
}

const TABLET_WORDS = new Set(
  ["गोली", "गोलियां", "गोलिया", "टैबलेट", "कैप्सूल", "goli", "goliyan", "tablet", "tablets", "tab", "capsule", "capsules"].map(norm),
);
// more ways a strength is written ("2 milligram", "2 मिग्रा", "1 gm"; "एम जी" is joined below)
const DOSE_UNITS = new Set(
  ["mg", "ml", "एमजी", "एमएल", "मिलीग्राम", "mcg", "milligram", "milligrams", "मिग्रा", "microgram", "micrograms", "माइक्रोग्राम", "एमसीजी", "gm", "g", "gram", "grams", "ग्राम"].map(norm),
);
// a clock time ("2 baje", "2 PM") or a wait ("aadha ghanta pehle") is not a number of tablets
const TIME_UNITS = new Set(
  ["बजे", "घंटा", "घंटे", "घंटों", "मिनट", "baje", "ghanta", "ghante", "ghanton", "minute", "minutes", "min", "mins", "hour", "hours", "hr", "hrs", "am", "pm", "oclock"].map(norm),
);
// "number 2", "at 2": the word before a number that makes it something other than a count
const NOT_A_COUNT_AFTER = new Set(["number", "नंबर", "nambar", "at"].map(norm));
// "dopahar ko nahi", "dopahar 0", "not in the afternoon": no tablet at that time
const NONE_AFTER = new Set(["नहीं", "नही", "मत", "nahi", "nahin", "mat"].map(norm));
const NONE_BEFORE = new Set(["not", "none", "nothing"].map(norm));
const POSTPOSITIONS = new Set(["को", "में", "मे", "पर", "ko", "mein", "me", "main", "par"].map(norm));
/** Small English words that may stand between "not" and the time of day, or between "tablet" and it. */
const ARTICLES = new Set(["in", "the", "at", "on", "a", "take", "it"]);
const ABBREVIATIONS: Record<string, "od" | "bd" | "tds" | "hs"> = {
  od: "od", "ओडी": "od",
  bd: "bd", bid: "bd", "बीडी": "bd",
  tds: "tds", tid: "tds", "टीडीएस": "tds",
  hs: "hs", "एचएस": "hs",
};
const ONCE_TWICE: Record<string, number> = { once: 1, twice: 2, thrice: 3 };
/** Everyday words around a dose that are in no other list. With the lists, they are the words that are not a name. */
const PLAIN_WORDS = [
  "रोज", "रोजाना", "हर", "दवा", "दवाई", "लेना", "लेनी", "लीजिए", "देना", "देनी", "यह", "ये", "इसकी", "वाली", "और", "फिर", "सिर्फ", "पत्ता", "पत्ते", "की", "का", "के", "है",
  "roz", "rozana", "har", "dawa", "dawai", "lena", "leni", "lijiye", "dena", "deni", "yeh", "ye", "iski", "wali", "aur", "phir", "sirf", "patta", "patte", "ki", "ka", "ke", "hai",
  "daily", "every", "day", "medicine", "medicines", "take", "give", "this", "that", "and", "then", "only", "strip", "with", "for", "of", "is",
];
const vocabularies = new WeakMap<Pack, Set<string>>();
/** Every word the parser has a meaning for, in this language. A longer word outside it is most likely a medicine's name. */
function vocabularyOf(pack: Pack): Set<string> {
  const ready = vocabularies.get(pack);
  if (ready) return ready;
  const words = new Set<string>();
  const add = (phrase: string) => norm(phrase).split(" ").forEach((w) => w && words.add(w));
  const walk = (value: unknown, key?: string) => {
    if (typeof value === "string") add(value);
    else if (typeof value === "number" && key) add(key);
    else if (Array.isArray(value)) value.forEach((v) => walk(v));
    else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => walk(v, k));
  };
  walk(pack.hear);
  [PLAIN_WORDS, NOT_DAILY, Object.keys(ABBREVIATIONS), Object.keys(ONCE_TWICE)].forEach((list) => list.forEach(add));
  for (const set of [TABLET_WORDS, DOSE_UNITS, TIME_UNITS, NOT_A_COUNT_AFTER, NONE_AFTER, NONE_BEFORE, POSTPOSITIONS, IN_A, ARTICLES]) set.forEach((w) => words.add(w));
  vocabularies.set(pack, words);
  return words;
}
/** "Glimepiride", "ग्लिमेपिराइड": a longer word the parser has no meaning for. */
const nameLike = (w: string | undefined, pack: Pack) => w !== undefined && w.length >= 4 && !/\d/.test(w) && !vocabularyOf(pack).has(w);

/** Words that take back what was just said. After a time of day they only mean "none then" (NONE_AFTER). */
const TAKES_BACK = new Set(["नहीं", "नही", "nahi", "nahin", "no", "not", "मतलब", "matlab", "sorry", "सॉरी", "actually", "scratch"].map(norm));
/** "din mein do baar": the word after "day" that makes it "in a day", not days of supply. */
const IN_A = new Set(["में", "मे", "mein", "me", "mai", "main"].map(norm));

/* Weekly, on alternate days, on named days, or only when needed: not a daily medicine. */
const NOT_DAILY = [
  "हफ्ते में", "सप्ताह में", "महीने में", "हर हफ्ते", "हर सप्ताह", "हर महीने", "साप्ताहिक",
  "hafte mein", "hafte me", "har hafte", "mahine mein", "mahine me", "har mahine",
  "weekly", "monthly", "once a week", "twice a week", "times a week", "per week", "every week", "once a month", "per month", "every month",
  "एक दिन छोड़कर", "एक दिन छोड़ कर", "एक दिन छोड़ के", "दिन छोड़कर", "दिन छोड़ कर", "हर दूसरे दिन", "हर तीसरे दिन",
  "ek din chhodkar", "ek din chhod kar", "ek din chhod ke", "ek din chodkar", "ek din chod kar", "har dusre din", "har doosre din",
  "alternate day", "alternate days", "every other day", "every alternate day", "every second day", "every third day",
  "जरूरत पड़ने पर", "जरूरत पड़े तो", "जरूरत हो तो", "जरूरत होने पर", "जरूरत पर", "दर्द होने पर", "दर्द हो तो", "बुखार होने पर", "बुखार आने पर", "बुखार हो तो", "एसओएस",
  "zaroorat padne par", "zarurat padne par", "jarurat padne par", "zaroorat ho to", "zarurat ho to", "dard hone par", "dard ho to", "bukhar hone par", "bukhar aane par", "bukhar ho to",
  "sos", "s o s", "prn", "when needed", "as needed", "if needed", "when required", "as required", "if required", "only when",
  "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "बृहस्पतिवार", "शुक्रवार", "शनिवार", "रविवार", "इतवार",
  "somvar", "somwar", "mangalvar", "mangalwar", "budhvar", "budhwar", "guruvar", "guruwar", "shukravar", "shukrawar", "shanivar", "shaniwar", "ravivar", "raviwar", "itwar",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  // the same things in other words and spellings
  "hafte main", "mahine main", "वीक में", "week mein", "week me", "week में", "once in a week", "in a week", "every 7 days", "every seven days",
  "7 din mein", "7 din me", "saat din mein", "7 दिन में", "सात दिन में",
  "ek din chhodke", "din chhodke", "din chhod ke", "din chod ke",
  "संडे", "मंडे", "ट्यूसडे", "वेडनेसडे", "थर्सडे", "फ्राइडे", "सैटरडे",
  "जब दर्द", "दर्द हो तब", "जब जरूरत", "जरूरत हो तब", "बुखार आए", "बुखार आये", "जब बुखार", "एस ओ एस",
  "jab dard", "dard ho toh", "dard ho tab", "jab zaroorat", "jab zarurat", "zaroorat pade", "zarurat pade", "zaroorat ho toh", "zarurat ho toh",
  "bukhar aaye", "bukhar aye", "bukhar ho toh", "jab bukhar",
  "when there is", "if there is", "if you get", "in case of", "whenever",
];

const emptyDoses = (): Record<Slot, number> => ({ morning: 0, afternoon: 0, night: 0 });

function toNumber(piece: string): number | null {
  if (piece === "½" || piece === "1/2") return 0.5;
  const n = Number(piece);
  return Number.isFinite(n) ? n : null;
}

const ascii = (text: string) => text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
const PIECE = "(½|1\\/2|[0-3](?:\\.5)?)";
// a full stop after the last number is the end of a sentence ("1-1-1."), not a decimal point
const SHORTHAND = `(?:^|[^\\d.])${PIECE}\\s*[-–—]\\s*${PIECE}\\s*[-–—]\\s*${PIECE}(?!\\d|\\.\\d)`;
/** How many times "1-0-1" is written. More than once is more than one medicine. */
const shorthands = (raw: string) => [...ascii(raw).matchAll(new RegExp(SHORTHAND, "g"))].length;

/** "1-0-1", "1 - 0 - 1", "½-0-½": morning, afternoon, night. */
function shorthand(raw: string): Record<Slot, number> | null {
  const m = ascii(raw).match(new RegExp(SHORTHAND));
  if (!m) return null;
  const [a, b, c] = [toNumber(m[1]), toNumber(m[2]), toNumber(m[3])];
  // "0-0-0" is no tablet at any time: not a dose.
  if (a === null || b === null || c === null || a + b + c === 0) return null;
  return { morning: a, afternoon: b, night: c };
}

interface Tok {
  w: string;
  num?: number;
  used?: boolean;
}

export function parseDose(heard: string, pack: Pack): ParsedDose {
  // "2. Raat ko ek goli": a list number put there by a dictation tool is not a number of tablets
  const raw = ascii(heard).replace(/^\s*\d{1,2}[.)]\s+(?=\D)/, "");
  // "1/2", "1½", "0.5", "2.5" and "8:30" are kept whole; norm() would split them at the slash, dot or colon
  const text = norm(
    raw
      .replace(/\b(one|1)\s+and\s+a\s+half\b/gi, "1.5")
      .replace(/\b(two|2)\s+and\s+a\s+half\b/gi, "2.5")
      .replace(/(\d)\s?½/g, "$1.5")
      .replace(/(^|[^\d/.])1\/2(?![\d/.])/g, "$1 ½ ")
      .replace(/(\d{1,2}):(\d{2})/g, " $1clock$2 ")
      .replace(/(\d+)\.(\d+)/g, "$1dot$2"),
  );
  const numbers = new Map<string, number>();
  for (const [word, value] of Object.entries(pack.hear.numbers)) numbers.set(norm(word), value);
  const has = (list: readonly string[], w: string) => list.some((x) => norm(x) === w);
  const isDecimal = (w: string) => /^\d+dot\d+$/.test(w);

  const toks: Tok[] = text
    .split(" ")
    .filter(Boolean)
    .map((w) => ({ w, num: numbers.has(w) ? numbers.get(w) : /^\d+$/.test(w) ? Number(w) : isDecimal(w) ? Number(w.replace("dot", ".")) : undefined }));

  // "do not take" is English, not the Hindi number two
  toks.forEach((t, i) => {
    if (t.w === "do" && toks[i + 1]?.w === "not") t.num = undefined;
  });

  // "0.5 goli" is half a tablet. Any other decimal is a strength ("Amlodipine 2.5", "0.5 mg"),
  // or a length of supply ("1.5 mahine"), and never a number of tablets.
  const halfTablets = (i: number) => toks[i].num! % 0.5 === 0 && toks[i + 1] !== undefined && TABLET_WORDS.has(toks[i + 1].w);
  const supplyUnit = (w: string | undefined) => w !== undefined && (has(pack.hear.units.day, w) || has(pack.hear.units.week, w) || has(pack.hear.units.month, w));
  toks.forEach((t, i) => {
    if (isDecimal(t.w) && !halfTablets(i) && !supplyUnit(toks[i + 1]?.w)) t.used = true;
  });

  const food: Food = findKey(text, pack.hear.food) ?? "any";
  const purpose = findKey(text, pack.hear.purposes);
  const notDaily = findPhrase(text, NOT_DAILY);

  // Days of supply: "ek mahine", "15 din", "2 weeks". A bare "mahine ki dawa" is one month.
  let days: number | null = null;
  toks.forEach((t, i) => {
    const factor = has(pack.hear.units.month, t.w) ? 30 : has(pack.hear.units.week, t.w) ? 7 : has(pack.hear.units.day, t.w) ? 1 : 0;
    if (!factor || days !== null) return;
    const prev = toks[i - 1];
    // "ek din mein do baar" is twice in a day, not one day of tablets.
    // whatever number comes before it: in "Metformin 500, din mein do baar" and "Glimepiride 2, din mein
    // do baar" that number is a strength: not days of supply, and not a number of tablets.
    if (factor === 1 && toks[i + 1] && IN_A.has(toks[i + 1].w)) {
      if (prev) prev.used = true;
      return;
    }
    if (prev && prev.num !== undefined && !prev.used && prev.num > 0) {
      days = Math.round(prev.num * factor);
      prev.used = true;
    } else if (factor > 1) days = factor;
  });

  // Strengths like "500 mg" are not tablet counts.
  // nor are clock times ("2 baje", "at 2"), waits ("aadha ghanta pehle") and "number 2".
  const unitAt = (i: number, units: Set<string>) => {
    const a = toks[i]?.w;
    const b = toks[i + 1]?.w;
    return a !== undefined && (units.has(a) || (b !== undefined && units.has(a + b)));
  };
  toks.forEach((t, i) => {
    if (t.num === undefined) return;
    const afterArticle = toks[i + 1] && (toks[i + 1].w === "a" || toks[i + 1].w === "an") ? i + 2 : i + 1;
    if (unitAt(i + 1, DOSE_UNITS) || unitAt(afterArticle, TIME_UNITS) || (toks[i - 1] && NOT_A_COUNT_AFTER.has(toks[i - 1].w))) t.used = true;
    // a decimal that was kept for the days of supply ("0.3 din mein") is still not a number of tablets
    if (isDecimal(t.w) && !halfTablets(i)) t.used = true;
  });

  // The number of tablets that was said, if any. Set further down, once strengths, days of
  // supply and "times a day" have been set aside.
  let said: number | null = null;

  // Times of day that were named
  const slotWord = new Map<string, Slot>();
  for (const slot of SLOTS) for (const phrase of pack.hear.slots[slot]) slotWord.set(norm(phrase).split(" ")[0], slot);
  const marks = toks.map((t, i) => ({ i, slot: slotWord.get(t.w) })).filter((m): m is { i: number; slot: Slot } => Boolean(m.slot));

  /** "dopahar ko nahi", "dopahar 0", "not in the afternoon": where the "none" for the time of day at `i` stands, or -1. */
  const noneFor = (i: number): number => {
    let k = i + 1;
    while (toks[k] && POSTPOSITIONS.has(toks[k].w)) k++;
    if (toks[k] && (NONE_AFTER.has(toks[k].w) || (toks[k].num === 0 && !toks[k].used))) return k;
    let b = i - 1;
    while (b >= 0 && ARTICLES.has(toks[b].w)) b--;
    return b >= 0 && b < i - 1 && NONE_BEFORE.has(toks[b].w) ? b : -1;
  };

  // Words that take something back, unless they only say "none at that time of day".
  const takenBack = toks.some((t, i) => (TAKES_BACK.has(t.w) || (t.w === "mean" && toks[i - 1]?.w === "i")) && !marks.some((m) => noneFor(m.i) === i));
  // Two medicines in one breath: two purposes, both food instructions, "1-0-1" twice, or a time of day that comes round again.
  const purposes = (Object.keys(pack.hear.purposes) as Purpose[]).filter((key) => findPhrase(text, pack.hear.purposes[key]));
  const bothFoods = Boolean(findPhrase(text, pack.hear.food.after) && findPhrase(text, pack.hear.food.before));
  const comesRound = marks.some((first, i) => marks.some((again, k) => k > i + 1 && again.slot === first.slot && marks.slice(i + 1, k).some((between) => between.slot !== first.slot)));
  // "Metformin twice a day, Amlodipine once in the morning": how often, said twice, is two medicines.
  const howOften = toks.filter((t) => t.w in ONCE_TWICE).length;
  const blended = purposes.length > 1 || bothFoods || comesRound || shorthands(raw) > 1 || howOften > 1;
  // Set when the numbers cannot be matched to the times of day for certain.
  let muddled = false;

  const done = (doses: Record<Slot, number>, via: ParsedDose["via"], uncertain: ParsedDose["uncertain"] = []): ParsedDose => {
    const result: ParsedDose = { doses, each: said, food, days, notDaily, purpose, uncertain, via, unclear: false };
    // A lone "nahi" or "bas" is an answer, not a medicine: only words that also carry a dose can be unclear.
    result.unclear = blended || muddled || (takenBack && !understoodNothing(result));
    return result;
  };

  // 1. Written shorthand: 1-0-1
  const written = shorthand(raw);
  if (written) return done(written, "shorthand");

  // 2. Spoken shorthand: "ek shunya ek", "one zero one", or "101" as one token
  const small = (x: Tok | undefined) => x !== undefined && x.num !== undefined && !x.used && x.num <= 3;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    // "200" and "120" are strengths, not 2-0-0 and 1-2-0. "100" is 1-0-0 only when nothing comes
    // before it: after a word ("Atenolol 100") it is a strength.
    if (!t.used && /^[01]{3}$/.test(t.w) && t.w !== "000" && (t.w !== "100" || i === 0)) {
      const [a, b, c] = t.w.split("").map(Number);
      return done({ morning: a, afternoon: b, night: c }, "shorthand");
    }
    const run = toks.slice(i, i + 3);
    // of four small numbers in a row the last three are the shorthand ("Glimepiride 2, 1 0 1")
    if (run.length === 3 && run.every(small) && !small(toks[i + 3]) && run.some((x) => x.num === 0) && run.some((x) => x.num! > 0)) {
      return done({ morning: run[0].num!, afternoon: run[1].num!, night: run[2].num! }, "shorthand");
    }
  }

  // 3. How many times a day: "do baar", "3 times", "twice"
  let times: number | null = null;
  toks.forEach((t, i) => {
    if (t.w in ONCE_TWICE) times = ONCE_TWICE[t.w];
    const next = toks[i + 1];
    if (t.num !== undefined && !t.used && next && has(pack.hear.times, next.w) && t.num >= 1 && t.num <= 3) {
      times = t.num;
      t.used = true;
    }
  });

  // 4. Doctors' abbreviations
  let abbreviation: "od" | "bd" | "tds" | "hs" | null = null;
  toks.forEach((t, i) => {
    const joined = toks[i + 1] ? t.w + toks[i + 1].w : "";
    // "T.D.S." and "टी डी एस" arrive as three letters
    const joined3 = toks[i + 2] ? joined + toks[i + 2].w : "";
    abbreviation = ABBREVIATIONS[t.w] ?? ABBREVIATIONS[joined] ?? ABBREVIATIONS[joined3] ?? abbreviation;
  });

  // 5. The number of tablets at each time of day that was named
  const isQty = (t: Tok | undefined) => t !== undefined && t.num !== undefined && !t.used && t.num > 0 && t.num <= 3;
  const firstQty = toks.findIndex((t) => isQty(t));
  said = toks[firstQty]?.num ?? null;
  // "Glimepiride 2 BD", "Glimepiride 2 subah": a small number in digits straight after a name, with
  // no "goli" beside it and no other count with one. It may be the strength or the number of
  // tablets. Ask. A number said as a word ("Amlodipine ek subah") is a count.
  const beside = (i: number) => TABLET_WORDS.has(toks[i + 1]?.w ?? "") || TABLET_WORDS.has(toks[i - 1]?.w ?? "");
  if (firstQty > 0 && /^\d+$/.test(toks[firstQty].w) && !beside(firstQty) && nameLike(toks[firstQty - 1].w, pack) && !toks.some((t, i) => isQty(t) && beside(i))) muddled = true;

  if (marks.length) {
    const doses = emptyDoses();
    const pending: Slot[] = [];
    // "do goli subah" puts the number first; "subah do goli" puts it after.
    const numbersFirst = firstQty !== -1 && firstQty < marks[0].i;
    for (const mark of marks) {
      // "dopahar ko nahi", "dopahar 0", "not in the afternoon": no tablet at this time.
      const none = noneFor(mark.i);
      if (none !== -1) {
        doses[mark.slot] = 0;
        if (toks[none].num === 0) toks[none].used = true;
        continue;
      }
      // A second word for the same time of day ("subah nashte se pehle") does not end the search for its number.
      const otherTime = (j: number) => slotWord.has(toks[j].w) && slotWord.get(toks[j].w) !== mark.slot;
      let found: Tok | undefined;
      if (numbersFirst) {
        let at = -1;
        for (let j = mark.i - 1; j >= Math.max(0, mark.i - 3); j--) {
          if (otherTime(j)) break;
          if (isQty(toks[j])) {
            found = toks[j];
            at = j;
            break;
          }
        }
        // "Glimepiride 2, subah ek goli". The number before the time has a word in front of it and no
        // "goli" beside it, and a count with "goli" follows the time: that count is the one that was meant, and
        // the first number is a strength. "Do goli subah, ek goli raat ko" is left alone: "do" has its "goli",
        // and that "ek goli" is the night's.
        if (found && at > 0 && !TABLET_WORDS.has(toks[at + 1].w) && !TABLET_WORDS.has(toks[at - 1].w)) {
          for (let j = mark.i + 1; j <= Math.min(toks.length - 2, mark.i + 4); j++) {
            if (otherTime(j)) break;
            if (isQty(toks[j]) && TABLET_WORDS.has(toks[j + 1].w)) {
              let n = j + 2;
              while (toks[n] && ARTICLES.has(toks[n].w)) n++;
              if (!toks[n] || !otherTime(n)) {
                found.used = true;
                found = toks[j];
              }
              break;
            }
          }
        }
      } else {
        for (let j = mark.i + 1; j <= Math.min(toks.length - 1, mark.i + 3); j++) {
          if (otherTime(j)) break;
          if (isQty(toks[j])) {
            found = toks[j];
            break;
          }
        }
      }
      if (found) {
        doses[mark.slot] = found.num!;
        found.used = true;
      } else if (!doses[mark.slot]) pending.push(mark.slot);
    }
    // "subah aur raat ek ek": the times without their own number share the one that was said.
    // a number with "goli" beside it is a count for certain, so it is preferred to a bare one.
    const withTablet = toks.find((t, i) => isQty(t) && toks[i + 1] !== undefined && TABLET_WORDS.has(toks[i + 1].w));
    const shared = (withTablet ?? toks.find((t) => isQty(t)))?.num ?? Object.values(doses).find((d) => d > 0) ?? 1;
    for (const slot of pending) if (!doses[slot]) doses[slot] = shared;
    // "Ek goli subah, dopahar ko do, raat ko ek": the numbers started before their time of day and
    // then came after it. A number left over at the end means they were matched one place out.
    if (numbersFirst && marks.length > 1) muddled = toks.some((t, i) => i > marks[marks.length - 1].i && isQty(t));
    return done(doses, "slots");
  }

  const each = said ?? 1;
  const kind = abbreviation as "od" | "bd" | "tds" | "hs" | null;
  if (kind === "hs") return done({ morning: 0, afternoon: 0, night: each }, "abbreviation");
  const perDay = times ?? (kind === "bd" ? 2 : kind === "tds" ? 3 : kind === "od" ? 1 : null);
  const via: ParsedDose["via"] = kind ? "abbreviation" : "times";
  if (perDay === 3) return done({ morning: each, afternoon: each, night: each }, via);
  if (perDay === 2) return done({ morning: each, afternoon: 0, night: each }, via);
  // Once a day, or nothing about time at all: the page must ask when.
  return done(emptyDoses(), perDay === 1 ? via : "none", ["time"]);
}

/** True when the words said nothing about a medicine: no time, no number, no food, no days, no purpose. */
export function understoodNothing(parsed: ParsedDose): boolean {
  return parsed.via === "none" && parsed.each === null && parsed.food === "any" && parsed.days === null && parsed.purpose === null && !parsed.notDaily;
}

/** True when the page still has to ask the time of day. */
export function needsTime(parsed: ParsedDose): boolean {
  return parsed.uncertain.includes("time") || !SLOTS.some((slot) => parsed.doses[slot] > 0);
}

/**
 * Fills in the time of day after the page has asked "subah, dopahar ya raat?".
 *
 * A number said with the time wins, for each time it was said with ("subah do, raat ek").
 * Otherwise the number said with the medicine is kept ("roz do goli"). With no number at
 * all it is one tablet.
 */
export function applyTimeAnswer(parsed: ParsedDose, answer: string, pack: Pack): ParsedDose {
  const text = norm(answer);
  const said = SLOTS.filter((slot) => pack.hear.slots[slot].some((p) => ` ${text} `.includes(` ${norm(p)} `)));
  const own = parseDose(answer, pack);
  // "Nahi nahi, raat ko": an answer that takes itself back is asked again
  if (own.unclear) return parsed;
  // "Somvar ko subah": the answer itself can say the medicine is not a daily one
  const notDaily = parsed.notDaily ?? own.notDaily;
  if (!said.length) return notDaily === parsed.notDaily ? parsed : { ...parsed, notDaily };
  const doses = emptyDoses();
  for (const slot of said) doses[slot] = own.each !== null ? own.doses[slot] || own.each : (parsed.each ?? 1);
  return { ...parsed, doses, notDaily, uncertain: [], via: "slots" };
}

/* ---------- a whole prescription said in one go ---------- */

/** "Pehli dawa ...", "doosri ...", "agli dawa ...", "next ...": the medicine giver moves on to another medicine. */
const MOVES_ON =
  "(?:पहली|पहला|दूसरी|दूसरा|तीसरी|तीसरा|चौथी|चौथा|पांचवीं|पाँचवीं|पांचवी|अगली|अगला|pehli|pehla|pahli|doosri|doosra|dusri|dusra|teesri|teesra|tisri|chauthi|paanchvi|agli|agla|first|second|third|fourth|fifth|next)";
/** Put in front of a sentence that starts another medicine for certain. */
const NEW = "\u0001";
/** "Agli dawa:", "next medicine,": words that only say another medicine starts. They are not part of it. */
const MOVING_ON = new RegExp(`^${MOVES_ON}(?:\\s+(?:दवा|दवाई|dawa|dawai|davai|medicine|one))?(?=[\\s,.:;-]|$)[\\s,.:;-]*`, "iu");

/**
 * Splits what was dictated into one piece per medicine, in the medicine giver's own words.
 * A dictation tool, or a person typing, can give the whole prescription at once:
 *
 *   "Sugar ki goli subah aur raat ek-ek, khane ke baad. BP ki goli subah ek, khali pet."
 *
 * A new medicine starts at "agli dawa" or a list number, or at a sentence that cannot belong
 * to the medicine before it: another purpose, the other food instruction, a time of day that
 * medicine already has, or a name with a strength. Sentences that only add to a medicine
 * ("30 din ki dawa hai.") stay with it. When in doubt it does not split: one medicine said in
 * two sentences ("Subah ek goli. Raat ko ek goli.") stays one. Every piece is still marked,
 * read back and confirmed on its own, so a wrong split is heard before anything is saved.
 */
export function splitMedicines(heard: string, pack: Pack): string[] {
  const whole = heard.trim();
  const marked = ascii(whole)
    // "1. ...  2. ..." at the start of a line or a sentence: a list of medicines
    .replace(/(^|[\n।.!?;]\s*)\d{1,2}[.)]\s+(?=\D)/g, `$1\n${NEW}`)
    .replace(new RegExp(`(^|[\\s,।.!?;:]+)(?=${MOVES_ON}(?:[\\s,.:]|$))`, "giu"), `$1\n${NEW}`)
    // a bullet is only the end of a sentence: one medicine can be written as two lines
    .replace(/(^|\n)\s*[-•*–]\s+/g, "$1\n");
  // A full stop ends a sentence unless it follows a single letter ("B.D.") or sits inside a number ("2.5").
  const sentences = marked
    .split(/[।!?;\n]+|(?<!(?:^|[\s.])\p{L})\.(?=\s|$)/u)
    // "Metformin 1-0-1, Amlodipine 1-0-0": written shorthand twice in a sentence is a list with commas
    .flatMap((s) => (shorthands(s) > 1 ? s.split(/,/) : [s]))
    .map((s) => s.replace(/[\s,:]+$/, "").trim())
    .filter((s) => s.replace(NEW, "").trim());

  interface Group {
    text: string;
    parsed: ParsedDose;
  }
  const hasDose = (p: ParsedDose) => p.via !== "none" || p.each !== null || Boolean(p.notDaily);
  const slotsOf = (p: ParsedDose) => SLOTS.filter((slot) => p.doses[slot] > 0);
  const sameDoses = (a: ParsedDose, b: ParsedDose) => SLOTS.every((slot) => a.doses[slot] === b.doses[slot]);
  /** "Atorvastatin 10 mg ...": an unknown first word and a strength. */
  const namesAStrength = (sentence: string) => {
    const words = norm(sentence).split(" ").filter(Boolean);
    const strength = words.some((w, i) => (/^\d+$/.test(w) && DOSE_UNITS.has(words[i + 1] ?? "")) || (/^\d+$/.test(w) && Number(w) >= 4 && !TIME_UNITS.has(words[i + 1] ?? "") && parseDose(`${w} ${words[i + 1] ?? ""}`, pack).days === null));
    return words.length > 1 && nameLike(words[0], pack) && strength;
  };

  const groups: Group[] = [];
  // "Agli dawa." said as a sentence of its own starts the medicine after it
  let carried = false;
  for (const sentence of sentences) {
    const starts = sentence.startsWith(NEW) || carried;
    carried = false;
    let text = sentence.replace(NEW, "").trim();
    if (starts) {
      const rest = text.replace(MOVING_ON, "").trim();
      if (!rest) {
        carried = true;
        continue;
      }
      text = rest;
    }
    const last = groups[groups.length - 1];
    if (!last) {
      groups.push({ text, parsed: parseDose(text, pack) });
      continue;
    }
    const own = parseDose(text, pack);
    const complete = (p: ParsedDose) => p.via === "shorthand" || p.via === "abbreviation";
    const cannotBelong =
      (hasDose(own) && Boolean(own.purpose)) ||
      // "only when there is fever" beside a daily medicine: one of them is left out, never both
      (hasDose(own) && Boolean(own.notDaily) !== Boolean(last.parsed.notDaily)) ||
      (complete(own) && hasDose(last.parsed) && !sameDoses(own, last.parsed)) ||
      (own.purpose !== null && last.parsed.purpose !== null && own.purpose !== last.parsed.purpose) ||
      (own.food !== "any" && last.parsed.food !== "any" && own.food !== last.parsed.food) ||
      (slotsOf(own).some((slot) => last.parsed.doses[slot] > 0) && !sameDoses(own, last.parsed)) ||
      (hasDose(own) && namesAStrength(text));
    if (hasDose(last.parsed) && (starts || cannotBelong)) groups.push({ text, parsed: own });
    else {
      last.text = `${last.text}. ${text}`;
      last.parsed = parseDose(last.text, pack);
    }
  }
  // Nothing to split: the words go on exactly as they were said.
  return groups.length > 1 ? groups.map((g) => g.text) : whole ? [whole] : [];
}
