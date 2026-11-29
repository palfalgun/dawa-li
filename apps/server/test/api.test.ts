import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallRecord, CallStepView, ConfigView, PatientView, PlanInput } from "@dawa/core";
import { app } from "../src/app";
import { config, enabled } from "../src/config";
import { tick } from "../src/engine";
import { voice as sarvamVoice } from "../src/sarvam";
import { db, dropSample, seed, setPersist } from "../src/store";

setPersist(false);

// A laptop may have real keys in .env. These tests still run as a fresh clone does: no keys,
// the demo clock, and no way out to the network, so a test can never ring a phone or spend credits.
const offline = vi.fn(async (): Promise<Response> => {
  throw new Error("A test tried to reach the network");
});

const get = async <T>(url: string) => (await app.request(url)).json() as Promise<T>;
const post = async <T>(url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body ?? {}) });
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
  Object.assign(config, { demoMode: true, tzOffsetMin: 330, publicUrl: undefined, counterPin: undefined });
  Object.assign(enabled, { sarvamSpeech: false, sarvamCalls: false });
  offline.mockClear();
  vi.stubGlobal("fetch", offline);
  seed();
  delete db.meta.clockMs;
});

afterEach(() => vi.unstubAllGlobals());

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
      "नमस्ते जी।",
      "मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है।",
      "सुबह के आठ बज गए हैं, दवा का समय हो गया है।",
      "अभी दो दवा लेनी हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "और दो लकीर वाले पत्ते से भी एक गोली, खाने से पहले।",
      "क्या आपने दवा ले ली?",
    ]);
    expect(first.say[4].gloss).toBe("One tablet from the strip with one line, after food.");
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

  it("recorded again for the same patient, today's doses are the new plan's only", async () => {
    await get("/api/patients/sample"); // the sample plan's doses for today now exist
    const saved = await post<{ patientId: string }>("/api/plans", { ...plan, patient: { ...plan.patient, phone: "98765 43210" } });
    expect(saved.body.patientId).toBe("sample");
    const practice = (await get<{ call: CallRecord }>("/api/patients/sample/incoming")).call;
    await post(`/api/calls/${practice.id}/hangup`);

    await post("/api/demo/clock", { set: "08:00" });
    const { call } = await get<{ call: CallRecord }>("/api/patients/sample/incoming");
    await post(`/api/calls/${call.id}/answer`);
    await post(`/api/calls/${call.id}/heard`, { text: "हाँ" });

    // The family page reads one dose per time of day. A dose left over from the plan that
    // was replaced would show this morning as "not yet" although he said yes.
    const view = await get<PatientView>("/api/patients/sample");
    expect(view.today.doses.map((d) => [d.slot, d.status])).toEqual([
      ["morning", "said_yes"],
      ["night", "pending"],
    ]);
    expect(view.today.doses.every((d) => d.planId === view.plan?.id)).toBe(true);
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

describe("the family's alerts", () => {
  it("drop 'the tablets are running out' once a new plan is recorded for the patient", async () => {
    // the sample plan is 25 days into 30, so the warning is there
    expect((await get<PatientView>("/api/patients/sample")).alerts.some((a) => a.type === "refill")).toBe(true);
    // the family comes back to the counter: a new month of tablets, same phone number
    await post("/api/plans", { ...plan, patient: { ...plan.patient, phone: "98765 43210" } });
    const view = await get<PatientView>("/api/patients/sample");
    expect(view.plan?.medicines).toHaveLength(2);
    expect(view.alerts.some((a) => a.type === "refill")).toBe(false);
  });
});

describe("a real phone call", () => {
  const realCall = { purpose: "dose", slot: "morning", channel: "sarvam_phone" };
  const counterPatient = async () => (await post<{ patientId: string }>("/api/plans", plan)).body.patientId;

  it("answers 'key not set' when the Sarvam agent keys are missing", async () => {
    const res = await post<{ error: string }>(`/api/patients/${await counterPatient()}/calls`, realCall);
    expect(res.status).toBe(501);
    expect(res.body.error).toBe("key_not_set");
  });

  describe("with the Sarvam agent keys set", () => {
    const sarvam = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ attempt_id: "att_1" })));
    const realAgent = { ...config.agent };

    beforeEach(() => {
      enabled.sarvamCalls = true;
      Object.assign(config.agent, { apiKey: "test-key", orgId: "org", workspaceId: "ws", appId: "app", appVersion: 3, connectionId: "conn", agentPhone: "+911100000000" });
      config.publicUrl = "https://dawa.test";
      sarvam.mockClear();
      vi.stubGlobal("fetch", sarvam);
    });

    afterEach(() => void Object.assign(config.agent, realAgent));

    it("never goes to the sample patient, whose number is made up", async () => {
      const res = await post<{ error: string; message: string }>("/api/patients/sample/calls", realCall);
      expect(res.status).toBe(403);
      expect(res.body.error).toBe("sample_patient");
      expect(res.body.message).toContain("made up");
      expect(sarvam).not.toHaveBeenCalled();
      expect((await get<{ call: CallRecord | null }>("/api/patients/sample/incoming")).call).toBeNull();
    });

    it("is a dose call only: a practice call stays on the on-screen phone", async () => {
      const id = await counterPatient();
      const res = await post<{ error: string }>(`/api/patients/${id}/calls`, { purpose: "practice", channel: "sarvam_phone" });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("dose_calls_only");
      expect(sarvam).not.toHaveBeenCalled();
      // the practice call that saving the plan started is still ringing on the on-screen phone
      expect((await get<{ call: CallRecord }>(`/api/patients/${id}/incoming`)).call).toMatchObject({ purpose: "practice", channel: "simulator", status: "ringing" });
    });

    it("gives the agent our fixed sentences, and our own rules judge what the patient said", async () => {
      const id = await counterPatient();
      const call = (await post<CallRecord>(`/api/patients/${id}/calls`, realCall)).body;
      expect(call).toMatchObject({ channel: "sarvam_phone", purpose: "dose", slot: "morning" });
      await vi.waitFor(async () => expect((await get<CallRecord>(`/api/calls/${call.id}`)).externalId).toBe("att_1"));

      expect(sarvam).toHaveBeenCalledTimes(1);
      const [url, init] = sarvam.mock.calls[0];
      expect(url).toBe("https://apps.sarvam.ai/api/outbounds/v1/orgs/org/workspaces/ws/outbounds");
      expect(new Headers(init?.headers).get("x-api-key")).toBe("test-key");
      const sent = JSON.parse(String(init?.body));
      expect(sent.user_config.user_phone_number).toBe("+919811122233");
      expect(sent.app_config).toMatchObject({
        app_id: "app",
        app_version: 3,
        connection_config: { connection_id: "conn", agent_phone_number: "+911100000000" },
        app_overrides: {
          initial_language_name: "Hindi",
          initial_bot_message:
            "नमस्ते जी। मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है। सुबह के आठ बज गए हैं, दवा का समय हो गया है। लाल निशान वाले पत्ते से एक गोली लेनी है, खाने के बाद। क्या आपने दवा ले ली?",
        },
      });
      expect(sent.app_config.agent_variables).toEqual({
        opening: sent.app_config.app_overrides.initial_bot_message,
        reply_who: "मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है।",
        reply_yes: "बहुत अच्छा। अपना ध्यान रखिएगा। नमस्ते।",
        reply_later: "कोई बात नहीं। मैं आधे घंटे में फिर फ़ोन करूँगी।",
        reply_repeat: "जी, फिर से बताती हूँ। सुबह के आठ बज गए हैं, दवा का समय हो गया है। लाल निशान वाले पत्ते से एक गोली लेनी है, खाने के बाद। क्या आपने दवा ले ली?",
        reply_unwell: "आप घबराइए मत। मैं अभी आपके परिवार को ख़बर कर रही हूँ। डॉक्टर को ज़रूर दिखाइए।",
        reply_unclear: "माफ़ कीजिए, ठीक से सुनाई नहीं दिया। दवा ले ली हो तो हाँ बोलिए।",
        reply_give_up: "कोई बात नहीं। मैं बाद में फिर फ़ोन करूँगी।",
      });
      expect(sent.webhook_config).toEqual({ url: "https://dawa.test/api/hooks/sarvam", metadata: { call_id: call.id } });

      // Sarvam reports the call as connected. Whether the dose counts is still ours to decide.
      await post("/api/hooks/sarvam", {
        status: "connected",
        webhook_config: { url: "https://dawa.test/api/hooks/sarvam", metadata: { call_id: call.id } },
        interaction_transcript: [
          { role: "agent", en_text: "Hello. It is 8 in the morning. Did you take your medicine?" },
          { role: "user", en_text: "Yes, I will take it in a while" },
        ],
      });
      const view = await get<PatientView>(`/api/patients/${id}`);
      expect(view.calls[0]).toMatchObject({ id: call.id, status: "ended", outcome: "later" });
      expect(view.today.doses.find((d) => d.slot === "morning")).toMatchObject({ status: "later", laterCount: 1 });
    });

    it("a call nobody picks up is a failed try, never a yes", async () => {
      const id = await counterPatient();
      const call = (await post<CallRecord>(`/api/patients/${id}/calls`, realCall)).body;
      await vi.waitFor(async () => expect((await get<CallRecord>(`/api/calls/${call.id}`)).externalId).toBe("att_1"));
      await post("/api/hooks/sarvam", { status: "no_answer", webhook_config: { metadata: { call_id: call.id } }, interaction_transcript: null });
      const view = await get<PatientView>(`/api/patients/${id}`);
      expect(view.calls[0]).toMatchObject({ id: call.id, status: "ended", outcome: "no_answer" });
      expect(view.today.doses.find((d) => d.slot === "morning")).toMatchObject({ status: "pending", failedTries: 1 });
    });
  });
});

describe("speaking through Sarvam", () => {
  const real = { ...config.speech };
  afterEach(() => void Object.assign(config.speech, real));

  it("uses one voice, the calling agent's, whatever the language", () => {
    Object.assign(config.speech, { ttsModel: "bulbul:v4-flash", ttsSpeaker: undefined });
    expect(sarvamVoice()).toBe("aparna_hi_customer");
    // a voice belongs to its model: another model speaks in its own voice unless one is named
    Object.assign(config.speech, { ttsModel: "bulbul:v3" });
    expect(sarvamVoice()).toBeUndefined();
    Object.assign(config.speech, { ttsSpeaker: "priya" });
    expect(sarvamVoice()).toBe("priya");
  });
});

describe("listening through Sarvam", () => {
  const realKey = config.speech.apiKey;
  afterEach(() => void (config.speech.apiKey = realKey));

  it("sends Chrome's recording as plain audio/webm, without the codec Sarvam refuses", async () => {
    const sarvam = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ transcript: "हाँ", language_code: "hi-IN" })));
    enabled.sarvamSpeech = true;
    config.speech.apiKey = "test-key";
    vi.stubGlobal("fetch", sarvam);

    const res = await app.request("/api/voice/stt?lang=hi", { method: "POST", headers: { "content-type": "audio/webm;codecs=opus" }, body: new Uint8Array(400) });

    expect(await res.json()).toEqual({ text: "हाँ", language: "hi-IN" });
    const [url, init] = sarvam.mock.calls[0];
    expect(url).toContain("/speech-to-text");
    const file = (init!.body as FormData).get("file") as File;
    expect(file.type).toBe("audio/webm");
    expect(file.name).toBe("speech.webm");
  });

  it("tries again when Sarvam says the account is over its rate limit, three times at most", async () => {
    const busy = () => new Response(JSON.stringify({ error: { code: "rate_limit_exceeded_error" } }), { status: 429, headers: { "retry-after": "0" } });
    const heard = () => new Response(JSON.stringify({ transcript: "हाँ", language_code: "hi-IN" }));
    const say = () => app.request("/api/voice/stt?lang=hi", { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(400) });
    enabled.sarvamSpeech = true;
    config.speech.apiKey = "test-key";

    const once = vi.fn(async (_url: string, _init?: RequestInit) => (once.mock.calls.length === 1 ? busy() : heard()));
    vi.stubGlobal("fetch", once);
    expect(await (await say()).json()).toEqual({ text: "हाँ", language: "hi-IN" });
    expect(once).toHaveBeenCalledTimes(2);

    const always = vi.fn(async (_url: string, _init?: RequestInit) => busy());
    vi.stubGlobal("fetch", always);
    expect((await say()).status).toBe(400);
    expect(always).toHaveBeenCalledTimes(3);

    // a connection that drops is tried again in the same way
    const dropped = vi.fn(async (_url: string, _init?: RequestInit) => {
      if (dropped.mock.calls.length < 3) throw new TypeError("fetch failed");
      return heard();
    });
    vi.stubGlobal("fetch", dropped);
    expect(await (await say()).json()).toEqual({ text: "हाँ", language: "hi-IN" });
    expect(dropped).toHaveBeenCalledTimes(3);
  });

  it("sends a second request beside the first when Sarvam is slow to answer, and uses whichever answers", async () => {
    vi.useFakeTimers();
    try {
      // the first request never comes back, as on a weak connection; the second answers at once
      const slow = vi.fn((_url: string, _init?: RequestInit) =>
        slow.mock.calls.length === 1 ? new Promise<Response>(() => undefined) : Promise.resolve(new Response(JSON.stringify({ transcript: "हाँ", language_code: "hi-IN" }))),
      );
      enabled.sarvamSpeech = true;
      config.speech.apiKey = "test-key";
      vi.stubGlobal("fetch", slow);

      const answer = app.request("/api/voice/stt?lang=hi", { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(400) });
      await vi.advanceTimersByTimeAsync(2000);
      expect(slow).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(slow).toHaveBeenCalledTimes(2);
      expect(await (await answer).json()).toEqual({ text: "हाँ", language: "hi-IN" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("live mode (DEMO_MODE=false)", () => {
  const realAgent = { ...config.agent };
  /** 30 Nov 2026 at this time of day in India, as the server's clock. */
  const india = (hhmm: string) => new Date(`2026-11-30T${hhmm}:00+05:30`);
  /** The first call after a plan is saved is the practice call. Nobody picks it up here. */
  const letPracticeGo = async (id: string) => {
    const { call } = await get<{ call: CallRecord | null }>(`/api/patients/${id}/incoming`);
    if (call) await post(`/api/calls/${call.id}/hangup`);
  };

  beforeEach(() => {
    config.demoMode = false;
    dropSample();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(india("06:30"));
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(config.agent, realAgent);
  });

  it("has no sample patient, and no list of patients for anyone to read", async () => {
    expect(db.patients).toEqual([]);
    expect((await app.request("/api/patients/sample")).status).toBe(404);
    await post("/api/plans", plan);
    expect(db.patients).toHaveLength(1);
    expect(await get<unknown[]>("/api/patients")).toEqual([]);
  });

  it("gives each plan a link that cannot be guessed", async () => {
    const first = (await post<{ patientId: string }>("/api/plans", plan)).body.patientId;
    const second = (await post<{ patientId: string }>("/api/plans", { ...plan, patient: { ...plan.patient, phone: "98222 33344" } })).body.patientId;
    expect(first).toMatch(/^pt_[a-z0-9]{18,}$/);
    expect(second).not.toBe(first);
    // made in the same instant, the two still share almost nothing after the time
    expect(first.slice(-12)).not.toBe(second.slice(-12));
    expect((await get<PatientView>(`/api/patients/${first}`)).patient.phone).toBe("9811122233");
  });

  it("refuses the demo routes: nobody can wipe the plans or move the clock", async () => {
    const { patientId } = (await post<{ patientId: string }>("/api/plans", plan)).body;
    expect((await post("/api/demo/reset")).status).toBe(400);
    expect((await post("/api/demo/clock", { set: "08:00" })).status).toBe(400);
    expect(db.patients.map((p) => p.id)).toEqual([patientId]);
  });

  it("uses the real time, and rings the phone on the screen at medicine time when no calling keys are set", async () => {
    const { patientId } = (await post<{ patientId: string }>("/api/plans", plan)).body;
    await letPracticeGo(patientId);
    tick();
    expect((await get<{ call: CallRecord | null }>(`/api/patients/${patientId}/incoming`)).call).toBeNull();

    vi.setSystemTime(india("08:01"));
    const { call } = await get<{ call: CallRecord }>(`/api/patients/${patientId}/incoming`);
    expect(call).toMatchObject({ purpose: "dose", slot: "morning", channel: "simulator" });
    expect(offline).not.toHaveBeenCalled();
  });

  it("rings the patient's own phone at medicine time when the calling keys and the counter PIN are set", async () => {
    const sarvam = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ attempt_id: "att_live" })));
    config.counterPin = "2468";
    const { patientId } = (await post<{ patientId: string }>("/api/plans", plan, { "x-counter-pin": "2468" })).body;
    await letPracticeGo(patientId);

    enabled.sarvamCalls = true;
    Object.assign(config.agent, { apiKey: "test-key", orgId: "org", workspaceId: "ws", appId: "app", appVersion: 3, connectionId: "conn", agentPhone: "+911100000000" });
    vi.stubGlobal("fetch", sarvam);
    vi.setSystemTime(india("08:01"));
    tick();
    await vi.waitFor(() => expect(sarvam).toHaveBeenCalled());

    const [url, init] = sarvam.mock.calls[0];
    expect(url).toContain("/outbounds");
    expect(JSON.stringify(JSON.parse(String(init?.body)))).toContain("+919811122233");
    expect(db.calls.at(-1)).toMatchObject({ patientId, purpose: "dose", slot: "morning", channel: "sarvam_phone" });
  });
});

describe("the counter PIN", () => {
  const realAgent = { ...config.agent };
  const india = (hhmm: string) => new Date(`2026-11-30T${hhmm}:00+05:30`);
  const withCallingKeys = () => {
    enabled.sarvamCalls = true;
    Object.assign(config.agent, { apiKey: "test-key", orgId: "org", workspaceId: "ws", appId: "app", appVersion: 3, connectionId: "conn", agentPhone: "+911100000000" });
  };
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(config.agent, realAgent);
  });

  it("is not asked for in demo mode, even when one is set", async () => {
    config.counterPin = "2468";
    expect((await get<ConfigView>("/api/config")).counter.pin).toBe(false);
    expect((await post("/api/plans", plan)).status).toBe(200);
  });

  it("live: a plan can be recorded only with the right PIN", async () => {
    Object.assign(config, { demoMode: false, counterPin: "2468" });
    dropSample();
    expect((await get<ConfigView>("/api/config")).counter.pin).toBe(true);

    expect((await post<{ error: string }>("/api/plans", plan)).body.error).toBe("pin_required");
    expect((await post("/api/plans", plan, { "x-counter-pin": "0000" })).status).toBe(401);
    expect(db.patients).toEqual([]);

    expect((await post("/api/counter/unlock", {}, { "x-counter-pin": "0000" })).status).toBe(401);
    expect((await post("/api/counter/unlock", {}, { "x-counter-pin": "2468" })).status).toBe(200);
    expect((await post("/api/plans", plan, { "x-counter-pin": "2468" })).status).toBe(200);
    expect(db.patients).toHaveLength(1);
  });

  it("live: someone guessing the PIN is slowed down", async () => {
    Object.assign(config, { demoMode: false, counterPin: "2468" });
    let last = 401;
    for (let i = 0; i < 12 && last === 401; i++) last = (await post("/api/counter/unlock", {}, { "x-counter-pin": String(1000 + i), "x-forwarded-for": "203.0.113.20" })).status;
    expect(last).toBe(429);
  });

  it("live, with no PIN set: the counter is open, so no real phone is ever rung", async () => {
    const sarvam = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ attempt_id: "att_x" })));
    config.demoMode = false;
    dropSample();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(india("06:30"));
    const { patientId } = (await post<{ patientId: string }>("/api/plans", plan)).body;
    const practice = (await get<{ call: CallRecord | null }>(`/api/patients/${patientId}/incoming`)).call;
    if (practice) await post(`/api/calls/${practice.id}/hangup`);

    withCallingKeys();
    vi.stubGlobal("fetch", sarvam);
    // "Call now" to the real phone is refused
    const now = await post<{ error: string }>(`/api/patients/${patientId}/calls`, { purpose: "dose", slot: "morning", channel: "sarvam_phone" });
    expect(now.status).toBe(403);
    expect(now.body.error).toBe("counter_pin_needed");
    // and at medicine time it is the phone on the screen that rings
    vi.setSystemTime(india("08:01"));
    const { call } = await get<{ call: CallRecord }>(`/api/patients/${patientId}/incoming`);
    expect(call).toMatchObject({ purpose: "dose", slot: "morning", channel: "simulator" });
    expect(sarvam).not.toHaveBeenCalled();
  });
});

describe("the speech routes, which spend the Sarvam key", () => {
  const realKey = config.speech.apiKey;
  afterEach(() => void (config.speech.apiKey = realKey));

  it("refuse a recording that is too large, and a caller who asks too often", async () => {
    const sarvam = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ transcript: "हाँ", language_code: "hi-IN" })));
    enabled.sarvamSpeech = true;
    config.speech.apiKey = "test-key";
    vi.stubGlobal("fetch", sarvam);
    const say = (headers: Record<string, string>, bytes: number) => app.request("/api/voice/stt?lang=hi", { method: "POST", headers: { "content-type": "audio/webm", ...headers }, body: new Uint8Array(bytes) });

    expect((await say({ "x-forwarded-for": "203.0.113.7" }, 2_000_001)).status).toBe(413);
    expect(sarvam).not.toHaveBeenCalled();

    let last = 200;
    for (let i = 0; i < 70 && last === 200; i++) last = (await say({ "x-forwarded-for": "203.0.113.8" }, 400)).status;
    expect(last).toBe(429);
    // another caller is not held back by the first
    expect((await say({ "x-forwarded-for": "203.0.113.9" }, 400)).status).toBe(200);
  });
});
