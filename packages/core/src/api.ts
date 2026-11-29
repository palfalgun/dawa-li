import type { Alert, AnswerKind, CallOutcome, CallRecord, DoseEvent, LangCode, Patient, Plan } from "./types";

/* What the server sends to the pages. Shared so the two cannot drift apart. */

export interface Spoken {
  text: string;
  /** The same line in English, for a screen that is set to English. */
  gloss?: string;
}

/** One step of a call: what to say, and whether to listen afterwards. */
export interface CallStepView {
  call: CallRecord;
  say: Spoken[];
  listen: boolean;
  ended: boolean;
  outcome?: CallOutcome;
  heardKind?: AnswerKind;
}

export interface ClockView {
  date: string;
  hhmm: string;
  minutes: number;
  iso: string;
  /** True when the clock is frozen and moved by hand. */
  demo: boolean;
}

export interface ConfigView {
  demoMode: boolean;
  /** False means "key not set": the pages fall back to the browser's own speech. */
  speech: { sarvam: boolean };
  /** False means real phone calls are off and the on-screen phone is used. */
  calls: { sarvam: boolean };
  /** True when the counter asks for a PIN before a plan can be recorded (live mode with COUNTER_PIN set). */
  counter: { pin: boolean };
  languages: Array<{ code: LangCode; name: string; nativeName: string; bcp47: string }>;
  clock: ClockView;
}

export interface PatientSummary {
  id: string;
  label: string;
  phone: string;
  language: LangCode;
  medicines: number;
  practiceDone: boolean;
}

export interface PatientView {
  patient: Patient;
  plan: Plan | null;
  today: { date: string; doses: DoseEvent[] };
  supply: { lastDay: string; daysLeft: number; warn: boolean } | null;
  /** Newest first. */
  alerts: Alert[];
  /** Newest first. */
  calls: CallRecord[];
  clock: ClockView;
}
