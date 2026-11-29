import { config, enabled } from "./config";

/*
 * Everything that talks to Sarvam, in one file. Nothing here runs unless its key is set.
 *
 *   Speech APIs   https://docs.sarvam.ai/api-reference/introduction     key: SARVAM_API_KEY
 *   Voice Agents  https://docs.sarvam.ai/voice-agents/api/introduction  key: SARVAM_AGENT_API_KEY
 *
 * NOT YET TESTED WITH REAL KEYS. The request shapes follow Sarvam's docs as of November 2026.
 * See docs/SARVAM.md for how to set up the agent and test a real call.
 */

const SPEECH = "https://api.sarvam.ai";
const APPS = "https://apps.sarvam.ai/api";

export class NotConfigured extends Error {
  constructor(what: string) {
    super(`${what}: key not set`);
  }
}

async function fail(res: Response, what: string): Promise<never> {
  const body = await res.text().catch(() => "");
  throw new Error(`Sarvam ${what} failed (${res.status}): ${body.slice(0, 300)}`);
}

/* ---------- speech ---------- */

/** Text to speech. Returns WAV audio. */
export async function tts(text: string, bcp47: string): Promise<Buffer> {
  if (!enabled.sarvamSpeech) throw new NotConfigured("Sarvam speech");
  const res = await fetch(`${SPEECH}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": config.speech.apiKey!, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: bcp47,
      model: config.speech.ttsModel,
      ...(config.speech.ttsSpeaker ? { speaker: config.speech.ttsSpeaker } : {}),
      // a little slower than normal: the listener is old and on a phone
      pace: config.speech.ttsPace,
    }),
  });
  if (!res.ok) await fail(res, "text-to-speech");
  const data = (await res.json()) as { audios?: string[] };
  if (!data.audios?.[0]) throw new Error("Sarvam text-to-speech returned no audio");
  return Buffer.from(data.audios[0], "base64");
}

/** Speech to text. Accepts what the browser records (WebM) as well as WAV and MP3. */
export async function stt(audio: ArrayBuffer, contentType: string, bcp47: string): Promise<{ text: string; language?: string }> {
  if (!enabled.sarvamSpeech) throw new NotConfigured("Sarvam speech");
  const form = new FormData();
  // Chrome records WebM, Safari records MP4. The name tells Sarvam which one it has been sent.
  const ext = /wav/.test(contentType) ? "wav" : /mp4|m4a|aac/.test(contentType) ? "m4a" : /mpeg|mp3/.test(contentType) ? "mp3" : /ogg/.test(contentType) ? "ogg" : "webm";
  // Chrome says "audio/webm;codecs=opus". Sarvam refuses a type with anything after the ";".
  const type = contentType.split(";")[0].trim() || "audio/webm";
  form.append("file", new Blob([audio], { type }), `speech.${ext}`);
  form.append("model", config.speech.sttModel);
  form.append("language_code", bcp47);
  const res = await fetch(`${SPEECH}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": config.speech.apiKey! },
    body: form,
  });
  if (!res.ok) await fail(res, "speech-to-text");
  const data = (await res.json()) as { transcript?: string; language_code?: string };
  return { text: data.transcript ?? "", language: data.language_code ?? undefined };
}

/* ---------- real phone calls through Sarvam Voice Agents ---------- */

const agentHeaders = () => ({ "X-API-Key": config.agent.apiKey!, "content-type": "application/json" });

export interface CallScript {
  opening: string;
  repeat: string;
  yes: string;
  later: string;
  unwell: string;
  unclear: string;
  giveUp: string;
}

/**
 * Places one call. The agent is given every sentence it may say, already in the patient's
 * language, so it reads our fixed sentences instead of writing its own.
 * Returns Sarvam's attempt id.
 */
export async function placeCall(opts: { phone: string; language: string; script: CallScript; metadata: Record<string, string> }): Promise<string> {
  if (!enabled.sarvamCalls) throw new NotConfigured("Sarvam calls");
  const a = config.agent;
  const phone = opts.phone.startsWith("+") ? opts.phone : `+91${opts.phone.replace(/\D/g, "").slice(-10)}`;
  const res = await fetch(`${APPS}/outbounds/v1/orgs/${a.orgId}/workspaces/${a.workspaceId}/outbounds`, {
    method: "POST",
    headers: agentHeaders(),
    body: JSON.stringify({
      app_config: {
        app_id: a.appId,
        app_version: a.appVersion,
        connection_config: { connection_id: a.connectionId, agent_phone_number: a.agentPhone },
        agent_variables: {
          reply_yes: opts.script.yes,
          reply_later: opts.script.later,
          reply_repeat: opts.script.repeat,
          reply_unwell: opts.script.unwell,
          reply_unclear: opts.script.unclear,
          reply_give_up: opts.script.giveUp,
        },
        app_overrides: { initial_bot_message: opts.script.opening, initial_language_name: opts.language },
      },
      user_config: { user_phone_number: phone },
      ...(config.publicUrl ? { webhook_config: { url: `${config.publicUrl}/api/hooks/sarvam`, metadata: opts.metadata } } : {}),
    }),
  });
  if (!res.ok) await fail(res, "outbound call");
  const data = (await res.json()) as { attempt_id?: string };
  if (!data.attempt_id) throw new Error("Sarvam outbound call returned no attempt id");
  return data.attempt_id;
}

export interface Attempt {
  attempt_id?: string | null;
  interaction_id?: string | null;
  connectivity_status?: string | null;
  end_datetime?: string | null;
  failure_reason?: string | null;
}

/** Looks an attempt up in Sarvam's analytics. Their list is cached for a minute, so poll gently. */
export async function findAttempt(attemptId: string): Promise<Attempt | null> {
  if (!enabled.sarvamCalls) throw new NotConfigured("Sarvam calls");
  const a = config.agent;
  const end = new Date(Date.now() + 5 * 60_000).toISOString();
  const start = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const query = new URLSearchParams({ start_datetime: start, end_datetime: end, sort_by: "attempted_at", sort_order: "desc", limit: "100" });
  const res = await fetch(`${APPS}/analytics/v1/${a.orgId}/${a.workspaceId}/${a.appId}/attempts?${query}`, { headers: agentHeaders() });
  if (!res.ok) await fail(res, "attempts");
  const data = (await res.json()) as { items?: Attempt[] };
  return data.items?.find((item) => item.attempt_id === attemptId) ?? null;
}

/** What was said on a call, in the language it was said in. */
export async function transcript(interactionId: string): Promise<Array<{ role: "assistant" | "user"; content: string }>> {
  if (!enabled.sarvamCalls) throw new NotConfigured("Sarvam calls");
  const a = config.agent;
  const res = await fetch(`${APPS}/analytics/v1/${a.orgId}/${a.workspaceId}/${a.appId}/transcripts/${interactionId}`, { headers: agentHeaders() });
  if (!res.ok) await fail(res, "transcript");
  const data = (await res.json()) as { messages?: Array<{ role: "assistant" | "user"; content: string }> };
  return data.messages ?? [];
}
