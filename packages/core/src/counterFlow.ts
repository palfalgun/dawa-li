import { SLOTS, type Colour, type Cue, type CueKind, type Food, type LangCode, type Medicine, type PlanInput, type Purpose, type Slot } from "./types";
import { getPack } from "./packs";
import type { Pack } from "./packs/types";
import { confirms, saysDone, wantsMore } from "./classify";
import { clashes, fitsBox, nextCount, parseColour, parseCueKind, parsePurpose, soundsTheSame } from "./cues";
import { applyTimeAnswer, needsTime, parseDose, splitMedicines, understoodNothing, type ParsedDose } from "./parse";
import { phoneDigits, wholeNumber } from "./phone";
import { findKey, findPhrase } from "./text";

/*
 * The conversation at the medicine counter, as a small state machine with no I/O, in the
 * same shape as the reminder call in callFlow.ts. The page speaks what it is given, listens,
 * and hands back what it heard. Every decision is made here, so every decision is tested.
 *
 * Two rules it keeps (CONTEXT.md, section 5.7):
 *   - It only ever says fixed sentences from a language pack.
 *   - A plan cannot be confirmed, and so cannot be saved, until all of it has been read aloud.
 */

/** A medicine as the counter builds it: everything except the id the server gives it. */
export type CounterMedicine = Omit<Medicine, "id">;

/** The server refuses a plan with more medicines than this. */
export const MAX_MEDICINES = 5;
/** Days of supply when the medicine giver did not say. The read-back says the number. */
export const DEFAULT_DAYS = 30;
// The server keeps at most this many days, and this many letters of a description
// (apps/server/src/app.ts). Trimming here first means what is read back is what is saved.
const MAX_DAYS = 120;
const MAX_CUE_LETTERS = 80;
const MAX_HEARD_LETTERS = 400;
/** After this many answers in a row that were not understood, the page waits for a tap. */
const MAX_MISSES = 2;

/** One thing the page says, independent of language. Render it with a pack. */
export type CounterLine =
  | { t: "askPhone" | "askLanguage" | "askPehchaan" | "askFirstMedicine" | "askNextMedicine" | "askTime" }
  | { t: "askColour" | "askLook" | "askPurpose" | "askMore" | "clash" | "notUnderstood" | "finalConfirm" | "saved" }
  | { t: "confirmPhone"; digits: string }
  /** Part of the number was heard: those digits are said back, and the rest is asked for. */
  | { t: "phoneSoFar"; digits: string }
  /** Which of the medicines that were dictated together the page is on now. */
  | { t: "thisMedicine"; doses: Record<Slot, number>; food: Food }
  | { t: "mark"; cue: Cue; slots: Slot[] }
  | { t: "confirmMedicine"; medicine: CounterMedicine }
  | { t: "finalIntro"; count: number }
  | { t: "readBack"; medicine: CounterMedicine };

export function renderCounterLine(line: CounterLine, pack: Pack): string {
  const c = pack.counter;
  switch (line.t) {
    case "confirmPhone":
      return c.confirmPhone(line.digits);
    case "phoneSoFar":
      return c.phoneSoFar(line.digits);
    case "thisMedicine":
      return c.thisMedicine(line.doses, line.food);
    case "mark":
      return c.mark(line.cue, line.slots);
    case "confirmMedicine":
      return c.confirmMedicine(c.readBack(line.medicine));
    case "finalIntro":
      return c.finalIntro(line.count);
    case "readBack":
      return c.readBack(line.medicine);
    default:
      return c[line.t];
  }
}

/**
 * The pharmacy's sentences that are the same for every plan, each once. What depends on the
 * plan (a number said back, a medicine read back) is made when it is first said.
 */
export function counterSentences(pack: Pack): string[] {
  const fixed = ["askPhone", "askLanguage", "askPehchaan", "askFirstMedicine", "askNextMedicine", "askTime", "askColour", "askLook", "askPurpose", "askMore", "clash", "notUnderstood", "finalConfirm", "saved"] as const;
  const lines: CounterLine[] = fixed.map((t) => ({ t }));
  for (let count = 1; count <= MAX_MEDICINES; count++) lines.push({ t: "finalIntro", count });
  return [...new Set(lines.map((line) => renderCounterLine(line, pack)))];
}

export type CounterStep =
  | "phone"
  | "phoneConfirm"
  | "label"
  | "language"
  | "pehchaan"
  | "medicine"
  | "time"
  | "mark"
  | "readBack"
  | "more"
  | "final"
  /** Read back and confirmed. The page now saves the plan. */
  | "confirmed"
  | "saved";

/** The medicine being recorded. It joins the plan only after its own read-back is confirmed. */
export interface CounterDraft {
  /** The medicine giver's words, kept for the record. */
  heard: string;
  parsed: ParsedDose;
  /** How this strip is marked: the patient's pehchaan, or pen lines when it cannot go in a box. */
  kind: CueKind;
  /** Null until the family has named a colour, a look or a purpose. */
  cue: Cue | null;
}

export interface CounterState {
  step: CounterStep;
  /** Said before the question: "I did not understand", or "that is the same as an earlier medicine". */
  lead: CounterLine[];
  /** The question. Empty on a step that is answered by a tap alone. */
  say: CounterLine[];
  /** True when the page should listen once it has finished speaking. */
  listen: boolean;
  /** Goes up whenever there is something new to say, so the page knows to speak again. */
  turn: number;
  /** Answers in a row that were not understood. */
  misses: number;
  /**
   * Why the last medicine was left out, for the page to explain on screen. "not_daily": it
   * is weekly, on alternate days or only when needed, and a plan only holds daily doses.
   */
  problem: "not_daily" | "too_many" | null;
  /**
   * The words of a dictated medicine the page could not use: one that was left out as not
   * daily, or one it could not read and now asks for again. Shown on screen, never spoken.
   */
  about: string | null;
  /**
   * Medicines that were dictated together and still wait their turn, in the medicine
   * giver's words. Each is marked, read back and confirmed on its own, like any other.
   */
  queue: string[];
  phone: string;
  /**
   * The digits heard so far while the number is still being said. A number said in two
   * halves, or cut short by a pause, is kept and added to; it is never asked for from the start.
   */
  phonePart: string;
  /** What the family calls the patient, written in each language a call can be in. */
  label: Record<LangCode, string> | null;
  language: LangCode | null;
  pehchaan: CueKind | null;
  callTo: "patient" | "helper";
  medicines: CounterMedicine[];
  draft: CounterDraft | null;
  /** True once the page has read the whole plan aloud. Until then it cannot be confirmed. */
  readOut: boolean;
  confirmedBy: "medicine_giver" | "family" | null;
}

/** What came back: words that were said or typed, or a tap on a choice. */
export type CounterAnswer =
  | { said: string }
  | { label: Record<LangCode, string> }
  | { language: LangCode }
  | { pehchaan: CueKind }
  | { helper: boolean }
  | { colour: Colour }
  | { purpose: Purpose }
  /** The family's own check against the prescription, when the counter is too busy. */
  | { familyChecked: true };

export function counterStart(): CounterState {
  return {
    step: "phone",
    lead: [],
    say: [{ t: "askPhone" }],
    listen: true,
    turn: 1,
    misses: 0,
    problem: null,
    about: null,
    queue: [],
    phone: "",
    phonePart: "",
    label: null,
    language: null,
    pehchaan: null,
    callTo: "patient",
    medicines: [],
    draft: null,
    readOut: false,
    confirmedBy: null,
  };
}

/** Everything to say on this turn, in order. */
export const counterLines = (state: CounterState): CounterLine[] => [...state.lead, ...state.say];

/* ---------- moving between steps ---------- */

type Patch = Partial<CounterState>;

/** Moves to a step, asks its question, and listens. */
const ask = (s: CounterState, step: CounterStep, say: CounterLine[], patch: Patch = {}): CounterState => ({
  ...s,
  ...patch,
  step,
  lead: [],
  say,
  listen: true,
  turn: s.turn + 1,
  misses: 0,
  problem: null,
  about: null,
});

/** Moves to a step that nothing is said on. */
const quiet = (s: CounterState, step: CounterStep, patch: Patch = {}): CounterState => ({
  ...ask(s, step, [], patch),
  listen: false,
});

/** "I did not understand", then the same question. After a few of these the page waits for a tap. */
function again(s: CounterState): CounterState {
  const misses = s.misses + 1;
  return {
    ...s,
    lead: [{ t: "notUnderstood" }],
    // the plan has been read out once already: only the last question is asked again
    say: s.step === "final" ? [{ t: "finalConfirm" }] : s.say,
    listen: misses <= MAX_MISSES,
    turn: s.turn + 1,
    misses,
    problem: null,
  };
}

/** "That is the same as an earlier medicine", then the same question. */
const afterClash = (s: CounterState): CounterState => ({ ...s, lead: [{ t: "clash" }], listen: true, turn: s.turn + 1, misses: 0, problem: null });

const askMedicine = (s: CounterState, patch: Patch = {}): CounterState =>
  ask(s, "medicine", [{ t: (patch.medicines ?? s.medicines).length ? "askNextMedicine" : "askFirstMedicine" }], { ...patch, draft: null });

/**
 * A medicine that is not taken every day cannot go in a plan of daily calls, and must never
 * be turned into a daily one. It is left out, and the page says why on screen.
 */
function leftOut(s: CounterState): CounterState {
  const misses = s.step === "medicine" ? s.misses + 1 : 1;
  return { ...askMedicine(s), lead: [{ t: "notUnderstood" }], listen: misses <= MAX_MISSES, misses, problem: "not_daily" };
}

/**
 * Two medicines must never share a description: not as it is stored, and not as the patient
 * will hear it in the language of the calls.
 */
const isTwin = (s: CounterState, cue: Cue) => clashes(cue, s.medicines) || soundsTheSame(cue, s.medicines, getPack(s.language ?? undefined));

/* ---------- one medicine ---------- */

const trimmed = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trim();
/** The family's own words for a tablet, without the punctuation a typed sentence ends in. */
const phrase = (text: string) => trimmed(text.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, ""), MAX_CUE_LETTERS);

const slotsOf = (doses: Record<Slot, number>) => SLOTS.filter((slot) => doses[slot] > 0);

function medicineOf(draft: CounterDraft & { cue: Cue }): CounterMedicine {
  const days = Math.round(draft.parsed.days ?? DEFAULT_DAYS);
  return {
    cue: draft.cue,
    doses: draft.parsed.doses,
    food: draft.parsed.food,
    days: Math.min(MAX_DAYS, Math.max(1, days)),
    heard: draft.heard,
  };
}

const hasCue = (draft: CounterDraft | null): draft is CounterDraft & { cue: Cue } => Boolean(draft?.cue);

/** Reads this one medicine back and asks "sahi hai?". */
function toReadBack(s: CounterState, draft: CounterDraft & { cue: Cue }): CounterState {
  return ask(s, "readBack", [{ t: "confirmMedicine", medicine: medicineOf(draft) }], { draft });
}

/** The doses are known. Now the strip is marked, or described, in the way the family chose. */
function toMark(s: CounterState, draft: CounterDraft): CounterState {
  const slots = slotsOf(draft.parsed.doses);
  const marked = (cue: Cue) => ask(s, "mark", [{ t: "mark", cue, slots }], { draft: { ...draft, kind: cue.kind, cue } });
  const numbered = (kind: "lines" | "bands") => marked({ kind, value: String(nextCount(kind, s.medicines)) });

  switch (s.pehchaan) {
    case "lines":
    case "bands":
      return numbered(s.pehchaan);
    case "box":
      if (fitsBox(draft.parsed.doses, s.medicines)) return marked({ kind: "box", value: "" });
      // A different number of tablets from the strips already in that box: the call could not
      // say one number for the whole box, so this strip gets pen lines instead. The screen says
      // why; nothing is said about it, because it is not the same as an earlier medicine.
      return numbered("lines");
    case "colour":
      return ask(s, "mark", [{ t: "askColour" }], { draft: { ...draft, kind: "colour", cue: null } });
    case "look":
      return ask(s, "mark", [{ t: "askLook" }], { draft: { ...draft, kind: "look", cue: null } });
    case "purpose": {
      // "Sugar ki goli, subah ek": the purpose was already said with the dose.
      const cue: Cue | null = draft.parsed.purpose ? { kind: "purpose", value: draft.parsed.purpose } : null;
      const asked = ask(s, "mark", [{ t: "askPurpose" }], { draft: { ...draft, kind: "purpose", cue: null } });
      if (!cue) return asked;
      return isTwin(s, cue) ? { ...asked, lead: [{ t: "clash" }] } : toReadBack(s, { ...draft, kind: "purpose", cue });
    }
    default:
      return s;
  }
}

/** A colour, a look or a purpose was given. Two medicines must never share a description. */
function described(s: CounterState, draft: CounterDraft, cue: Cue): CounterState {
  return isTwin(s, cue) ? afterClash(s) : toReadBack(s, { ...draft, cue });
}

function onMark(s: CounterState, draft: CounterDraft, a: CounterAnswer, pack: Pack): CounterState {
  switch (draft.kind) {
    case "lines":
    case "bands":
    case "box":
      // The page has said how to mark the strip, and waits for "ho gaya".
      if (!("said" in a) || !hasCue(draft)) return s;
      return saysDone(a.said, pack) ? toReadBack(s, draft) : again(s);
    case "colour": {
      const colour = "colour" in a ? a.colour : "said" in a ? parseColour(a.said, pack) : undefined;
      if (colour === undefined) return s;
      return colour ? described(s, draft, { kind: "colour", value: colour }) : again(s);
    }
    case "look": {
      if (!("said" in a)) return s;
      const words = phrase(a.said);
      return words ? described(s, draft, { kind: "look", value: words }) : again(s);
    }
    case "purpose": {
      // The purpose may be said in the language of the calls rather than the counter's.
      const known = (said: string) => parsePurpose(said, pack) ?? parsePurpose(said, getPack(s.language ?? undefined));
      const value = "purpose" in a ? a.purpose : "said" in a ? (known(a.said) ?? phrase(a.said)) : undefined;
      if (value === undefined) return s;
      return value ? described(s, draft, { kind: "purpose", value }) : again(s);
    }
  }
}

/* ---------- the whole plan ---------- */

/** Reads the whole plan back. Only after that can it be confirmed. */
function toFinal(s: CounterState): CounterState {
  const say: CounterLine[] = [
    { t: "finalIntro", count: s.medicines.length },
    ...s.medicines.map((medicine): CounterLine => ({ t: "readBack", medicine })),
    { t: "finalConfirm" },
  ];
  return ask(s, "final", say, { draft: null, readOut: false, confirmedBy: null, queue: [] });
}

/* ---------- medicines said one at a time, or all in one go ---------- */

/** The doses are known, or the time of day still has to be asked. */
function begun(s: CounterState, words: string, parsed: ParsedDose): CounterState {
  const draft: CounterDraft = { heard: trimmed(words, MAX_HEARD_LETTERS), parsed, kind: s.pehchaan!, cue: null };
  return needsTime(parsed) ? ask(s, "time", [{ t: "askTime" }], { draft }) : toMark(s, draft);
}

/**
 * The next medicine of several that were dictated together. Nothing about it is kept until
 * it has been marked, read back and confirmed like any other medicine.
 */
function fromQueue(s: CounterState, pack: Pack): CounterState {
  const [words, ...queue] = s.queue;
  if (words === undefined) return ask(s, "more", [{ t: "askMore" }], { draft: null });
  const rest: CounterState = { ...s, queue, draft: null };
  const parsed = parseDose(words, pack);
  // Not a daily medicine: left out, said so on screen, and the page goes on to the next one.
  if (parsed.notDaily) return { ...fromQueue(rest, pack), problem: "not_daily", about: words };
  // Not understood: this one is asked for again. The others keep waiting.
  if (understoodNothing(parsed) || parsed.unclear) return { ...askMedicine(rest), lead: [{ t: "notUnderstood" }], about: words };
  const next = begun(rest, words, parsed);
  // Say which medicine this is, so the right strip is picked up.
  const which: CounterLine[] = needsTime(parsed) ? [] : [{ t: "thisMedicine", doses: parsed.doses, food: parsed.food }];
  return { ...next, lead: [...which, ...next.lead] };
}

const confirmed = (s: CounterState, by: "medicine_giver" | "family"): CounterState => quiet(s, "confirmed", { confirmedBy: by });

/**
 * What the conversation does with an answer. Returns the same state, untouched, when the
 * answer does not belong to the step it is on.
 */
export function counterAnswer(s: CounterState, a: CounterAnswer, pack: Pack): CounterState {
  switch (s.step) {
    case "phone": {
      if (!("said" in a)) return s;
      const heard = phoneDigits(a.said, pack);
      const readBack = (phone: string) => ask(s, "phoneConfirm", [{ t: "confirmPhone", digits: phone }], { phone, phonePart: "" });
      // The whole number in one go. It also takes the place of any part heard before it.
      const whole = wholeNumber(heard);
      if (whole) return readBack(whole);
      // "Galat": the digits heard so far are dropped. Digits said with it start the number again.
      const dropped = confirms(a.said, pack) === false;
      if (!heard) return dropped && s.phonePart ? ask(s, "phone", [{ t: "askPhone" }], { phonePart: "" }) : again(s);
      // The same digits once more are a repeat (or the page hearing itself), not more of the
      // number: the page says where it is and listens again.
      if (!dropped && heard === s.phonePart) return ask(s, "phone", s.say, { phonePart: s.phonePart });
      // Part of the number: it is kept and said back, and the page listens for the rest.
      const part = (dropped ? "" : s.phonePart) + heard;
      const joined = wholeNumber(part);
      if (joined) return readBack(joined);
      // More digits than a number has. Nothing is cut to fit: the number is asked for from the start.
      if (part.length > 10) return { ...again(s), say: [{ t: "askPhone" }], phonePart: "" };
      return ask(s, "phone", [{ t: "phoneSoFar", digits: part }], { phonePart: part });
    }

    case "phoneConfirm": {
      if (!("said" in a)) return s;
      // a corrected number instead of a yes or a no: read that one back
      const corrected = wholeNumber(phoneDigits(a.said, pack));
      if (corrected) return ask(s, "phoneConfirm", [{ t: "confirmPhone", digits: corrected }], { phone: corrected });
      const ok = confirms(a.said, pack);
      if (ok === null) return again(s);
      return ok ? quiet(s, "label") : ask(s, "phone", [{ t: "askPhone" }], { phone: "", phonePart: "" });
    }

    case "label":
      return "label" in a ? ask(s, "language", [{ t: "askLanguage" }], { label: a.label }) : s;

    case "language": {
      const language = "language" in a ? a.language : "said" in a ? findKey(a.said, pack.hear.languages) : undefined;
      if (language === undefined) return s;
      // "Hindi, not English" names two languages, and the longer word used to win. Ask again instead.
      if ("said" in a && (Object.keys(pack.hear.languages) as LangCode[]).filter((code) => findPhrase(a.said, pack.hear.languages[code])).length > 1) return again(s);
      return language ? ask(s, "pehchaan", [{ t: "askPehchaan" }], { language }) : again(s);
    }

    case "pehchaan": {
      const helper = (): CounterState => ask(s, "pehchaan", [{ t: "askPehchaan" }], { callTo: "helper" });
      if ("helper" in a) return a.helper ? helper() : { ...s, callTo: "patient" };
      const kind = "pehchaan" in a ? a.pehchaan : "said" in a ? parseCueKind(a.said, pack) : undefined;
      if (kind === undefined) return s;
      if (kind === null) return again(s);
      // "Someone else gives the medicine": the calls go to them, and the question still stands.
      return kind === "helper" ? helper() : askMedicine(s, { pehchaan: kind });
    }

    case "medicine": {
      if (!("said" in a) || !s.pehchaan) return s;
      // Several medicines dictated in one go: they wait in a queue and are taken one by one.
      const pieces = splitMedicines(a.said, pack);
      if (pieces.length > 1) {
        const room = MAX_MEDICINES - s.medicines.length;
        const queue = [...pieces, ...s.queue];
        const next = fromQueue({ ...s, queue: queue.slice(0, room) }, pack);
        return queue.length > room && !next.problem ? { ...next, problem: "too_many" } : next;
      }
      const parsed = parseDose(a.said, pack);
      if (parsed.notDaily) return leftOut(s);
      // "Bas": there was no other medicine after all. Only when nothing else was understood.
      // With medicines still waiting it means "leave this one": the page goes on to the next.
      if (understoodNothing(parsed)) {
        if (wantsMore(a.said, pack) !== false) return again(s);
        return s.queue.length ? fromQueue(s, pack) : s.medicines.length ? toFinal(s) : again(s);
      }
      // "Subah ek goli, nahi nahi, do goli", or two medicines run together: asked again, never guessed.
      if (parsed.unclear) return again(s);
      return begun(s, a.said, parsed);
    }

    case "time": {
      if (!("said" in a) || !s.draft) return s;
      const parsed = applyTimeAnswer(s.draft.parsed, a.said, pack);
      if (parsed.notDaily) return leftOut(s);
      return needsTime(parsed) ? again(s) : toMark(s, { ...s.draft, parsed });
    }

    case "mark":
      return s.draft ? onMark(s, s.draft, a, pack) : s;

    case "readBack": {
      if (!("said" in a) || !hasCue(s.draft)) return s;
      const ok = confirms(a.said, pack);
      if (ok === null) return again(s);
      // "Galat": nothing of this medicine is kept. It is recorded again from the start.
      if (!ok) return askMedicine(s);
      const medicines = [...s.medicines, medicineOf(s.draft)];
      if (medicines.length >= MAX_MEDICINES) return toFinal({ ...s, medicines });
      // More medicines were dictated with this one: the next of them, without asking "aur dawa hai?"
      if (s.queue.length) return fromQueue({ ...s, medicines }, pack);
      return ask(s, "more", [{ t: "askMore" }], { medicines, draft: null });
    }

    case "more": {
      if (!("said" in a)) return s;
      const more = wantsMore(a.said, pack);
      if (more === null) return again(s);
      if (more && s.medicines.length < MAX_MEDICINES) return askMedicine(s);
      return s.medicines.length ? toFinal(s) : askMedicine(s);
    }

    case "final": {
      // Safety rule 7: a plan that has not been read back to the end cannot be confirmed.
      if (!s.readOut) return s;
      if ("familyChecked" in a) return confirmed(s, "family");
      if (!("said" in a)) return s;
      const ok = confirms(a.said, pack);
      if (ok === null) return again(s);
      // "Galat": back to "another medicine?", where one can be taken out or added.
      return ok ? confirmed(s, "medicine_giver") : ask(s, "more", [{ t: "askMore" }], { readOut: false });
    }

    default:
      return s;
  }
}

/** "Say that again." A plan that is being read back is read back from the start. */
export function counterRepeat(s: CounterState): CounterState {
  if (s.step === "final") return { ...toFinal(s), readOut: s.readOut };
  if (!s.say.length) return s;
  if (s.step === "saved") return { ...s, turn: s.turn + 1 };
  return { ...s, lead: [], listen: true, turn: s.turn + 1, misses: 0 };
}

/** The page has finished reading the whole plan aloud. */
export function counterReadOut(s: CounterState): CounterState {
  return s.step === "final" && !s.readOut ? { ...s, readOut: true } : s;
}

/** Takes a medicine out of the plan so far. A plan that was being read back is read back again. */
export function counterRemove(s: CounterState, index: number): CounterState {
  if (s.step === "confirmed" || s.step === "saved" || !s.medicines[index]) return s;
  const next: CounterState = { ...s, medicines: s.medicines.filter((_, i) => i !== index), readOut: false };
  if (s.step === "final") return next.medicines.length ? toFinal(next) : askMedicine(next);
  if (s.step === "more" && !next.medicines.length) return askMedicine(next);
  return next;
}

/**
 * The plan to send to the server. There is none until the plan has been read back and
 * confirmed, so nothing else can be saved.
 */
export function counterPlan(s: CounterState): PlanInput | null {
  if (s.step !== "confirmed" || !s.confirmedBy || !s.language || !s.pehchaan || !s.medicines.length) return null;
  return {
    patient: { label: s.label?.[s.language] ?? "", phone: s.phone, language: s.language, callTo: s.callTo, pehchaan: s.pehchaan },
    medicines: s.medicines,
    confirmedBy: s.confirmedBy,
  };
}

/** The server has saved the plan. */
export function counterSaved(s: CounterState): CounterState {
  return s.step === "confirmed" ? { ...quiet(s, "saved"), say: [{ t: "saved" }] } : s;
}

/** The server refused the plan. Nothing is lost: back to "another medicine?" to put it right. */
export function counterReopen(s: CounterState): CounterState {
  return s.step === "confirmed" ? ask(s, "more", [{ t: "askMore" }], { confirmedBy: null, readOut: false }) : s;
}
