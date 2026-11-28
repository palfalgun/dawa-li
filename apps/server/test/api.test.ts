import { beforeEach, describe, expect, it } from "vitest";
import type { CallRecord, CallStepView, ConfigView, PatientView, PlanInput } from "@dawa/core";
import { app } from "../src/app";
import { db, seed, setPersist } from "../src/store";

setPersist(false);

const get = async <T>(url: string) => (await app.request(url)).json() as Promise<T>;
const post = async <T>(url: string, body?: unknown) => {
  const res = await app.request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return { status: res.status, body: (await res.json()) as T };
};

const plan: PlanInput = {
  patient: { label: "माँ", phone: "98111 22233", language: "hi", pehchaan: "colour" },
  medicines: [
    { cue: { kind: "colour", value: "red" }, doses: { morning: 1, afternoon: 0, night: 1 }, food: "after", days: 30 },
    { cue: { kind: "colour", value: "blue" }, doses: { morning: 0, afternoon: 0, night: 0.5 }, food: "any", days: 30 },
  ],
  confirmedBy: "medicine_giver",
};

beforeEach(() => {
  seed();
  delete db.meta.clockMs;
});

describe("with no keys set", () => {
  it("starts, and says which optional services are off", async () => {
    const cfg = await get<ConfigView>("/api/config");
    expect(cfg.speech.sarvam).toBe(false);
    expect(cfg.calls.sarvam).toBe(false);
    expect(cfg.demoMode).toBe(true);
    expect(cfg.clock.hhmm).toBe("07:55");
  });

  it("answers 'key not set' for Sarvam speech instead of failing", async () => {
    const res = await post<{ error: string }>("/api/voice/tts", { text: "नमस्ते", lang: "hi" });
    expect(res.status).toBe(501);
    expect(res.body.error).toBe("key_not_set");
  });

  it("has a sample patient so the first screen is never empty", async () => {
    const view = await get<PatientView>("/api/patients/sample");
    expect(view.plan?.medicines).toHaveLength(3);
    expect(view.alerts.some((a) => a.type === "refill")).toBe(true);
  });
});

describe("a morning dose, end to end", () => {
  it("rings at 8:00, speaks the strips, and records a yes", async () => {
    expect((await get<{ call: CallRecord | null }>("/api/patients/sample/incoming")).call).toBeNull();
    await post("/api/demo/clock", { set: "08:00" });
    const { call } = await get<{ call: CallRecord }>("/api/patients/sample/incoming");
    expect(call).toMatchObject({ status: "ringing", purpose: "dose", slot: "morning" });

    const first = (await post<CallStepView>(`/api/calls/${call.id}/answer`)).body;
    expect(first.say.map((s) => s.text)).toEqual([
      "नमस्ते।",
      "मैं दवा याद दिलाने वाला कंप्यूटर सहायक हूँ। आपके परिवार ने मुझे लगाया है।",
      "सुबह के आठ बजे हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "दो लकीर वाले पत्ते से एक गोली, खाने से पहले।",
      "दवा ली?",
    ]);
    expect(first.say[3].gloss).toBe("One tablet from the strip with one line, after food.");
    expect(first.listen).toBe(true);

    const done = (await post<CallStepView>(`/api/calls/${call.id}/heard`, { text: "हाँ ले ली", confidence: 0.9 })).body;
    expect(done).toMatchObject({ ended: true, outcome: "said_yes", heardKind: "yes" });

    const view = await get<PatientView>("/api/patients/sample");
    expect(view.today.doses.find((d) => d.slot === "morning")?.status).toBe("said_yes");
  });

  it("'later' calls again after 30 minutes, and a third 'later' tells the family", async () => {
    await post("/api/demo/clock", { set: "08:00" });
    for (let round = 0; round < 3; round++) {
      const { call } = await get<{ call: CallRecord }>("/api/patients/sample/incoming");
      expect(call?.status).toBe("ringing");
      await post(`/api/calls/${call.id}/answer`);
      const step = (await post<CallStepView>(`/api/calls/${call.id}/heard`, { text: "अभी नहीं" })).body;
      expect(step.outcome).toBe("later");
      expect((await get<{ call: CallRecord | null }>("/api/patients/sample/incoming")).call).toBeNull();
      await post("/api/demo/clock", { advanceMin: 31 });
    }
    const view = await get<PatientView>("/api/patients/sample");
    expect(view.today.doses.find((d) => d.slot === "morning")?.status).toBe("missed");
    expect(view.alerts[0]).toMatchObject({ type: "missed", message: "पापा ने सुबह की दवा के लिए हाँ नहीं कहा।" });
  });

  it("feeling unwell tells the family at once", async () => {
    const call = (await post<CallRecord>("/api/patients/sample/calls", { purpose: "dose", slot: "night" })).body;
    await post(`/api/calls/${call.id}/answer`);
    const step = (await post<CallStepView>(`/api/calls/${call.id}/heard`, { text: "हाँ पर चक्कर आ रहा है" })).body;
    expect(step.outcome).toBe("unwell");
    const view = await get<PatientView>("/api/patients/sample");
    const alert = view.alerts.find((a) => a.type === "unwell");
    expect(alert?.message).toContain("डॉक्टर");
    expect(alert?.gloss).toContain("feel unwell");
  });

  it("silence twice is never a yes: the dose stays open and is tried again", async () => {
    const call = (await post<CallRecord>("/api/patients/sample/calls", { purpose: "dose", slot: "morning" })).body;
    await post(`/api/calls/${call.id}/answer`);
    await post(`/api/calls/${call.id}/heard`, { text: null });
    const step = (await post<CallStepView>(`/api/calls/${call.id}/heard`, { text: null })).body;
    expect(step.outcome).toBe("unclear");
    const view = await get<PatientView>("/api/patients/sample");
    expect(view.today.doses.find((d) => d.slot === "morning")).toMatchObject({ status: "pending", failedTries: 1 });
  });
});

describe("a plan from the counter", () => {
  it("is saved, then a practice call checks he can find each strip", async () => {
    const saved = await post<{ patientId: string }>("/api/plans", plan);
    expect(saved.status).toBe(200);
    const id = saved.body.patientId;
    const { call } = await get<{ call: CallRecord }>(`/api/patients/${id}/incoming`);
    expect(call.purpose).toBe("practice");
    const first = (await post<CallStepView>(`/api/calls/${call.id}/answer`)).body;
    expect(first.say.at(-1)?.text).toBe("लाल निशान वाला पत्ता हाथ में उठाइए। मिल जाए तो हाँ बोलिए।");
    await post(`/api/calls/${call.id}/heard`, { text: "हाँ" });
    const last = (await post<CallStepView>(`/api/calls/${call.id}/heard`, { text: "हाँ मिल गया" })).body;
    expect(last.outcome).toBe("practice_ok");
    expect((await get<PatientView>(`/api/patients/${id}`)).patient.practiceDone).toBe(true);
  });

  it("refuses two medicines with the same description", async () => {
    const bad = { ...plan, medicines: [plan.medicines[0], { ...plan.medicines[1], cue: { kind: "colour" as const, value: "red" } }] };
    const res = await post<{ message: string }>("/api/plans", bad);
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("same description");
  });

  it("refuses a phone number that is not 10 digits", async () => {
    const res = await post("/api/plans", { ...plan, patient: { ...plan.patient, phone: "12345" } });
    expect(res.status).toBe(400);
  });
});
