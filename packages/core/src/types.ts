/*
 * The shapes every part of Dawa Li? shares. The plan is the contract between the counter
 * (which makes it) and the calls (which read it). Change these only together, in one small PR.
 */

export type LangCode = "hi" | "en";

export const SLOTS = ["morning", "afternoon", "night"] as const;
export type Slot = (typeof SLOTS)[number];

/** When each reminder call goes out, in the patient's local time. */
export const SLOT_TIME: Record<Slot, string> = { morning: "08:00", afternoon: "14:00", night: "21:00" };

export type Food = "before" | "after" | "any";

/**
 * How the patient recognises a medicine ("pehchaan").
 * lines: pen lines we add · colour: a colour mark we add · bands: rubber bands, for weak eyesight
 * box: a box per time of day · look: the tablet or strip in the family's words
 * purpose: what it is for ("sugar ki goli")
 */
export const CUE_KINDS = ["lines", "colour", "bands", "box", "look", "purpose"] as const;
export type CueKind = (typeof CUE_KINDS)[number];

export const COLOURS = ["red", "blue", "green", "yellow", "black", "white", "pink", "orange"] as const;
export type Colour = (typeof COLOURS)[number];

export const PURPOSES = ["sugar", "bp", "thyroid", "heart", "gas", "cholesterol", "pain", "vitamin"] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface Cue {
  kind: CueKind;
  /** lines and bands: "1" to "5" · colour: a Colour · box: unused · look: the phrase as said · purpose: a Purpose or a phrase */
  value: string;
}

export interface Medicine {
  id: string;
  cue: Cue;
  /** Tablets at each time. 1-0-1 is { morning: 1, afternoon: 0, night: 1 }. */
  doses: Record<Slot, number>;
  food: Food;
  /** Days of supply handed over at the counter. */
  days: number;
  /** What the medicine giver said, word for word, kept for the record. */
  heard?: string;
}

export interface Patient {
  id: string;
  /** What the family calls the patient: "Papa", "Maa". Used in messages to the family. */
  label: string;
  phone: string;
  language: LangCode;
  /** Who picks up the reminder call: the patient, or a helper who gives the medicine. */
  callTo: "patient" | "helper";
  familyPhone?: string;
  /** The way this patient recognises medicines, chosen at the counter. */
  pehchaan: CueKind;
  /** True once the practice call has checked that he can find every medicine. */
  practiceDone: boolean;
  createdAt: string;
}

export interface Plan {
  id: string;
  patientId: string;
  medicines: Medicine[];
  /** Who said "sahi hai" at the read-back. */
  confirmedBy: "medicine_giver" | "family";
  confirmedAt: string;
  /** First day of calls, YYYY-MM-DD. */
  startDate: string;
  active: boolean;
}

/** The five kinds of answer a patient can give. */
export type AnswerKind = "yes" | "later" | "repeat" | "unwell" | "unclear";

/** "said_yes" is deliberate: a yes on the phone is not proof the tablet was taken. */
export type DoseStatus = "pending" | "said_yes" | "later" | "missed" | "unwell";

export interface DoseEvent {
  id: string;
  patientId: string;
  planId: string;
  date: string;
  slot: Slot;
  status: DoseStatus;
  /** Calls that ended without a clear answer, or were not picked up. */
  failedTries: number;
  /** Times he said "later". */
  laterCount: number;
  /** Do not call again before this moment (ISO). */
  nextCallAt?: string;
  updatedAt: string;
}

export type CallPurpose = "dose" | "practice";
export type CallChannel = "simulator" | "sarvam_phone";

export interface CallTurn {
  who: "system" | "patient";
  text: string;
  /** The same line in English, for the family's log and for judges. */
  gloss?: string;
  kind?: AnswerKind;
  at: string;
}

export type CallOutcome = "said_yes" | "later" | "unwell" | "unclear" | "no_answer" | "practice_ok" | "practice_failed";

export interface CallRecord {
  id: string;
  patientId: string;
  doseId?: string;
  slot?: Slot;
  purpose: CallPurpose;
  channel: CallChannel;
  status: "ringing" | "active" | "ended";
  turns: CallTurn[];
  outcome?: CallOutcome;
  /** Position inside the call flow; opaque to everything but the flow. */
  state?: unknown;
  /** Id of the attempt at the outside calling service, when a real call was placed. */
  externalId?: string;
  startedAt: string;
  endedAt?: string;
}

export type AlertType = "missed" | "unwell" | "refill" | "practice_failed" | "no_answer";

export interface Alert {
  id: string;
  patientId: string;
  type: AlertType;
  message: string;
  gloss?: string;
  createdAt: string;
  /** The plan this is about, when it is about one: "the tablets are running out" is. */
  planId?: string;
}

/** What the counter page sends when the plan has been read back and confirmed. */
export interface PlanInput {
  patient: {
    label: string;
    phone: string;
    language: LangCode;
    callTo?: "patient" | "helper";
    familyPhone?: string;
    pehchaan: CueKind;
  };
  medicines: Array<Omit<Medicine, "id">>;
  confirmedBy: "medicine_giver" | "family";
}

/** Retry rules, in minutes. */
export const RULES = {
  laterRetryMin: 30,
  unclearRetryMin: 10,
  maxLater: 2,
  maxFailedTries: 2,
  /** A dose still open this long after its time is marked missed. */
  missedAfterMin: 180,
  refillWarnDays: 5,
  /** Seconds to wait for an answer on a call. */
  listenSeconds: 6,
} as const;
