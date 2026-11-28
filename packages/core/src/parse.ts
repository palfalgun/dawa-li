import { SLOTS, type Food, type Purpose, type Slot } from "./types";
import type { Pack } from "./packs/types";
import { findKey, norm } from "./text";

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
  food: Food;
  /** Days of supply, if said. */
  days: number | null;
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
  if (a === null || b === null || c === null) return null;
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

  // Days of supply: "ek mahine", "15 din", "2 weeks". A bare "mahine ki dawa" is one month.
  let days: number | null = null;
  toks.forEach((t, i) => {
    const factor = has(pack.hear.units.month, t.w) ? 30 : has(pack.hear.units.week, t.w) ? 7 : has(pack.hear.units.day, t.w) ? 1 : 0;
    if (!factor || days !== null) return;
    const prev = toks[i - 1];
    if (prev && prev.num !== undefined && !prev.used && prev.num > 0) {
      days = Math.round(prev.num * factor);
      prev.used = true;
    } else if (factor > 1) days = factor;
  });

  // Strengths like "500 mg" are not tablet counts.
  toks.forEach((t, i) => {
    if (t.num !== undefined && toks[i + 1] && DOSE_UNITS.has(toks[i + 1].w)) t.used = true;
  });

  const done = (doses: Record<Slot, number>, via: ParsedDose["via"], uncertain: ParsedDose["uncertain"] = []): ParsedDose => ({
    doses,
    food,
    days,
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
    if (run.length === 3 && run.every((x) => x.num !== undefined && !x.used && x.num <= 3) && run.some((x) => x.num === 0)) {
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

  const each = toks.find((t) => isQty(t))?.num ?? 1;
  const kind = abbreviation as "od" | "bd" | "tds" | "hs" | null;
  if (kind === "hs") return done({ morning: 0, afternoon: 0, night: each }, "abbreviation");
  const perDay = times ?? (kind === "bd" ? 2 : kind === "tds" ? 3 : kind === "od" ? 1 : null);
  const via: ParsedDose["via"] = kind ? "abbreviation" : "times";
  if (perDay === 3) return done({ morning: each, afternoon: each, night: each }, via);
  if (perDay === 2) return done({ morning: each, afternoon: 0, night: each }, via);
  // Once a day, or nothing about time at all: the page must ask when.
  return done(emptyDoses(), perDay === 1 ? via : "none", ["time"]);
}

/** Fills in the time of day after the page has asked "subah, dopahar ya raat?". */
export function applyTimeAnswer(parsed: ParsedDose, answer: string, pack: Pack): ParsedDose {
  const text = norm(answer);
  const said = SLOTS.filter((slot) => pack.hear.slots[slot].some((p) => ` ${text} `.includes(` ${norm(p)} `)));
  if (!said.length) return parsed;
  const each = Object.values(parsed.doses).find((d) => d > 0) ?? parseDose(answer, pack).doses[said[0]] ?? 1;
  const doses = emptyDoses();
  for (const slot of said) doses[slot] = each || 1;
  return { ...parsed, doses, uncertain: [], via: "slots" };
}
