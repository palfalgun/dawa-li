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
}

const TABLET_WORDS = new Set(
  ["गोली", "गोलियां", "गोलिया", "टैबलेट", "कैप्सूल", "goli", "goliyan", "tablet", "tablets", "tab", "capsule", "capsules"].map(norm),
);
const DOSE_UNITS = new Set(["mg", "ml", "एमजी", "एमएल", "मिलीग्राम", "mcg"].map(norm));
const ABBREVIATIONS: Record<string, "od" | "bd" | "tds" | "hs"> = {
  od: "od", "ओडी": "od",
  bd: "bd", bid: "bd", "बीडी": "bd",
  tds: "tds", tid: "tds", "टीडीएस": "tds",
  hs: "hs", "एचएस": "hs",
};
const ONCE_TWICE: Record<string, number> = { once: 1, twice: 2, thrice: 3 };
/** "din mein do baar": the word after "day" that makes it "in a day", not days of supply. */
const IN_A = new Set(["में", "मे", "mein", "me", "mai"].map(norm));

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
];

const emptyDoses = (): Record<Slot, number> => ({ morning: 0, afternoon: 0, night: 0 });

function toNumber(piece: string): number | null {
  if (piece === "½" || piece === "1/2") return 0.5;
  const n = Number(piece);
  return Number.isFinite(n) ? n : null;
}

/** "1-0-1", "1 - 0 - 1", "½-0-½": morning, afternoon, night. */
function shorthand(raw: string): Record<Slot, number> | null {
  const text = raw.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  const piece = "(½|1\\/2|[0-3](?:\\.5)?)";
  const m = text.match(new RegExp(`(?:^|[^\\d.])${piece}\\s*[-–—]\\s*${piece}\\s*[-–—]\\s*${piece}(?![\\d.])`));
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

export function parseDose(raw: string, pack: Pack): ParsedDose {
  const text = norm(raw);
  const numbers = new Map<string, number>();
  for (const [word, value] of Object.entries(pack.hear.numbers)) numbers.set(norm(word), value);
  const has = (list: readonly string[], w: string) => list.some((x) => norm(x) === w);

  const toks: Tok[] = text
    .split(" ")
    .filter(Boolean)
    .map((w) => ({ w, num: numbers.has(w) ? numbers.get(w) : /^\d+$/.test(w) ? Number(w) : undefined }));

  const food: Food = findKey(text, pack.hear.food) ?? "any";
  const purpose = findKey(text, pack.hear.purposes);
  const notDaily = findPhrase(text, NOT_DAILY);

  // Days of supply: "ek mahine", "15 din", "2 weeks". A bare "mahine ki dawa" is one month.
  let days: number | null = null;
  toks.forEach((t, i) => {
    const factor = has(pack.hear.units.month, t.w) ? 30 : has(pack.hear.units.week, t.w) ? 7 : has(pack.hear.units.day, t.w) ? 1 : 0;
    if (!factor || days !== null) return;
    const prev = toks[i - 1];
    // "ek din mein do baar" is twice in a day, not one day of tablets
    if (factor === 1 && toks[i + 1] && IN_A.has(toks[i + 1].w) && (prev?.num === undefined || prev.num === 1)) {
      if (prev) prev.used = true;
      return;
    }
    if (prev && prev.num !== undefined && !prev.used && prev.num > 0) {
      days = Math.round(prev.num * factor);
      prev.used = true;
    } else if (factor > 1) days = factor;
  });

  // Strengths like "500 mg" are not tablet counts.
  toks.forEach((t, i) => {
    if (t.num !== undefined && toks[i + 1] && DOSE_UNITS.has(toks[i + 1].w)) t.used = true;
  });

  // The number of tablets that was said, if any. Set further down, once strengths, days of
  // supply and "times a day" have been set aside.
  let said: number | null = null;

  const done = (doses: Record<Slot, number>, via: ParsedDose["via"], uncertain: ParsedDose["uncertain"] = []): ParsedDose => ({
    doses,
    each: said,
    food,
    days,
    notDaily,
    purpose,
    uncertain,
    via,
  });

  // 1. Written shorthand: 1-0-1
  const written = shorthand(raw);
  if (written) return done(written, "shorthand");

  // 2. Spoken shorthand: "ek shunya ek", "one zero one", or "101" as one token
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t.used && /^[012]{3}$/.test(t.w) && t.w !== "000") {
      const [a, b, c] = t.w.split("").map(Number);
      return done({ morning: a, afternoon: b, night: c }, "shorthand");
    }
    const run = toks.slice(i, i + 3);
    if (run.length === 3 && run.every((x) => x.num !== undefined && !x.used && x.num <= 3) && run.some((x) => x.num === 0) && run.some((x) => x.num! > 0)) {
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
    abbreviation = ABBREVIATIONS[t.w] ?? ABBREVIATIONS[joined] ?? abbreviation;
  });

  // 5. Times of day that were named
  const slotWord = new Map<string, Slot>();
  for (const slot of SLOTS) for (const phrase of pack.hear.slots[slot]) slotWord.set(norm(phrase).split(" ")[0], slot);
  const marks = toks.map((t, i) => ({ i, slot: slotWord.get(t.w) })).filter((m): m is { i: number; slot: Slot } => Boolean(m.slot));
  const isQty = (t: Tok | undefined) => t !== undefined && t.num !== undefined && !t.used && t.num > 0 && t.num <= 3;
  const firstQty = toks.findIndex((t) => isQty(t));
  said = toks[firstQty]?.num ?? null;

  if (marks.length) {
    const doses = emptyDoses();
    const pending: Slot[] = [];
    // "do goli subah" puts the number first; "subah do goli" puts it after.
    const numbersFirst = firstQty !== -1 && firstQty < marks[0].i;
    for (const mark of marks) {
      let found: Tok | undefined;
      if (numbersFirst) {
        for (let j = mark.i - 1; j >= Math.max(0, mark.i - 3); j--) {
          if (slotWord.has(toks[j].w)) break;
          if (isQty(toks[j])) {
            found = toks[j];
            break;
          }
        }
      } else {
        for (let j = mark.i + 1; j <= Math.min(toks.length - 1, mark.i + 3); j++) {
          if (slotWord.has(toks[j].w)) break;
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
    const shared = toks.find((t) => isQty(t))?.num ?? Object.values(doses).find((d) => d > 0) ?? 1;
    for (const slot of pending) if (!doses[slot]) doses[slot] = shared;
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
  // "Somvar ko subah": the answer itself can say the medicine is not a daily one
  const notDaily = parsed.notDaily ?? own.notDaily;
  if (!said.length) return notDaily === parsed.notDaily ? parsed : { ...parsed, notDaily };
  const doses = emptyDoses();
  for (const slot of said) doses[slot] = own.each !== null ? own.doses[slot] || own.each : (parsed.each ?? 1);
  return { ...parsed, doses, notDaily, uncertain: [], via: "slots" };
}
