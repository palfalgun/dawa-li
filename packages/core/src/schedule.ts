import { RULES, SLOTS, SLOT_TIME, type Plan, type Slot } from "./types";

/* Dates are plain "YYYY-MM-DD" strings and times "HH:MM", in the patient's local time. */

export const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The times of day this plan has any tablet at. */
export function slotsOf(plan: Pick<Plan, "medicines">): Slot[] {
  return SLOTS.filter((slot) => plan.medicines.some((m) => m.doses[slot] > 0));
}

/** Times of day whose call time has passed. */
export function dueSlots(plan: Pick<Plan, "medicines">, nowHHMM: string): Slot[] {
  return slotsOf(plan).filter((slot) => minutesOf(SLOT_TIME[slot]) <= minutesOf(nowHHMM));
}

/** When the tablets run out, counting the medicine with the shortest supply. */
export function supply(plan: Pick<Plan, "medicines" | "startDate">, today: string) {
  const shortest = Math.min(...plan.medicines.map((m) => m.days));
  const lastDay = addDays(plan.startDate, Math.max(0, shortest - 1));
  const daysLeft = daysBetween(today, lastDay) + 1;
  return { lastDay, daysLeft, warn: daysLeft <= RULES.refillWarnDays };
}

/** Tablets that should be left in a strip today if every dose was taken. */
export function tabletsLeft(med: { doses: Record<Slot, number>; days: number }, startDate: string, today: string): number {
  const perDay = SLOTS.reduce((sum, s) => sum + med.doses[s], 0);
  const elapsed = Math.max(0, daysBetween(startDate, today));
  return Math.max(0, perDay * (med.days - elapsed));
}
