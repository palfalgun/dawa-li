import type { CallRecord, CallStepView, ClockView, ConfigView, PatientSummary, PatientView, PlanInput, Slot } from "@dawa/core";

/* Every call the pages make to the server. Routes are listed in docs/CONTRACTS.md. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** The counter PIN, when the server asks for one. Kept for this browser tab only, never written into a page. */
const PIN = "dawa.pin";
function pinHeader(): Record<string, string> {
  try {
    const pin = sessionStorage.getItem(PIN);
    return pin ? { "x-counter-pin": pin } : {};
  } catch {
    return {};
  }
}

async function request<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST", extra: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new ApiError(res.status, data.message ?? data.error ?? res.statusText, data.error);
  return data as T;
}

export const api = {
  config: () => request<ConfigView>("/config"),
  patients: () => request<PatientSummary[]>("/patients"),
  patient: (id: string) => request<PatientView>(`/patients/${id}`),
  savePlan: (plan: PlanInput) => request<{ patientId: string; planId: string }>("/plans", plan, "POST", pinHeader()),
  /** Checks the counter PIN with the server and, when it is right, keeps it for this tab. Throws when it is wrong. */
  unlockCounter: async (pin: string) => {
    await request<{ ok: boolean }>("/counter/unlock", {}, "POST", { "x-counter-pin": pin });
    try {
      sessionStorage.setItem(PIN, pin);
    } catch {
      // a private window: the PIN is asked for again when the plan is saved
    }
  },
  counterUnlocked: () => "x-counter-pin" in pinHeader(),
  callNow: (id: string, purpose: "dose" | "practice", slot?: Slot, channel?: "simulator" | "sarvam_phone") =>
    request<CallRecord>(`/patients/${id}/calls`, { purpose, slot, channel }),
  incoming: (id: string) => request<{ call: CallRecord | null; clock: ClockView }>(`/patients/${id}/incoming`),
  answer: (callId: string) => request<CallStepView>(`/calls/${callId}/answer`, {}),
  heard: (callId: string, text: string | null, confidence?: number) => request<CallStepView>(`/calls/${callId}/heard`, { text, confidence }),
  hangUp: (callId: string) => request<CallRecord>(`/calls/${callId}/hangup`, {}),
  setClock: (hhmm: string) => request<ClockView>("/demo/clock", { set: hhmm }),
  advanceClock: (minutes: number) => request<ClockView>("/demo/clock", { advanceMin: minutes }),
  reset: () => request<{ ok: boolean }>("/demo/reset", {}),
};
