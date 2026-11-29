import { config, enabled } from "./config";

/*
 * Everything that talks to Sarvam, in one file. Nothing here runs unless its key is set.
 *
 *   Speech APIs   https://docs.sarvam.ai/api-reference/introduction     key: SARVAM_API_KEY
 *   Voice Agents  https://docs.sarvam.ai/voice-agents/api/introduction  key: SARVAM_AGENT_API_KEY
 *
 * Speech is tested with a real key. Real calls are not yet: their request shapes follow
 * Sarvam's docs as of November 2026. CONTEXT.md, section 7, says how to set up the agent.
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

/** When a request has not answered by now, a second one goes out beside it. */
const SECOND_TRY_MS = 2500;
/** Everything is given up at this point. Sarvam answers a sentence or a short recording in about a second. */
const SPEECH_TIMEOUT_MS = 12_000;
/** How many times a request that fails at once is made. */
const SPEECH_TRIES = 3;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** "Not now": a rate limit or a busy server. Not an answer, so another try may still get one. */
class NotNow extends Error {
  constructor(readonly res: Response) {
    super(`Sarvam answered ${res.status}`);
  }
}

/**
 * One speech request, made to hold up on a poor connection and a busy service.
 *
 *   - It can fail at once: the connection drops, or Sarvam answers 429 (it counts speech
 *     requests for the whole account, a minute at a time) or 5xx. It is tried again, up to
 *     SPEECH_TRIES times, after a short wait or the wait Sarvam asks for.
 *   - It can just hang: a weak Wi-Fi link loses it on the way. When it has not answered
 *     after a few seconds, a second request goes out beside it and whichever answers first
 *     is used. Each request has a connection of its own.
 *   - Nothing waits longer than SPEECH_TIMEOUT_MS.
 *
 * Only for speech. Placing a call is never tried twice: the phone might ring twice.
 */
async function speech(path: string, init: () => { method: string; headers: Record<string, string>; body: BodyInit }): Promise<Response> {
  const giveUp = AbortSignal.timeout(SPEECH_TIMEOUT_MS);
  const attempt = async (): Promise<Response> => {
    const made = init();
    // A new connection for each request. A connection kept open between two answers can die
    // unnoticed on a weak link, and the next request sent down it hangs or fails.
    const res = await fetch(`${SPEECH}${path}`, { ...made, headers: { ...made.headers, connection: "close" }, signal: giveUp });
    if (res.status === 429 || res.status >= 500) throw new NotNow(res);
    return res;
  };
  const errors: unknown[] = [];
  /** The last word when no try got an answer: Sarvam's refusal if there was one, so its reason is reported. */
  const unanswered = (): Response => {
    const refusal = errors.find((err): err is NotNow => err instanceof NotNow);
    if (refusal) return refusal.res;
    throw errors[0];
  };

  for (let tries = 1; ; tries++) {
    const first = attempt();
    const early = await Promise.race([first.then((res) => ({ res }), (err: unknown) => ({ err })), sleep(SECOND_TRY_MS).then(() => null)]);
    if (early && "res" in early) return early.res;
    if (early) {
      // Failed at once. Wait a little, or as long as Sarvam asks within reason, and try again.
      errors.push(early.err);
      if (tries >= SPEECH_TRIES || giveUp.aborted) return unanswered();
      const asked = early.err instanceof NotNow ? Number(early.err.res.headers.get("retry-after") ?? 0) * 1000 : 0;
      await sleep(Math.min(2000, Math.max(300 * tries, asked)));
      continue;
    }
    // Still no answer: a second request beside the first.
    const second = attempt();
    try {
      const winner = await Promise.any([first, second]);
      // the slower answer, if it ever comes, is not needed
      for (const other of [first, second]) void other.then((res) => (res === winner ? undefined : res.body?.cancel())).catch(() => undefined);
      return winner;
    } catch (all) {
      errors.push(...(all as AggregateError).errors);
      return unanswered();
    }
  }
}

/**
 * The pages speak with the voice a real call has, so the phone on the screen and the
 * patient's own phone sound like the same woman. A voice belongs to one model and one
 * language, so there is one for each language we speak.
 */
const VOICES: Record<string, Record<string, string>> = {
  "bulbul:v4-flash": { "hi-IN": "aparna_hi_customer", "en-IN": "aparna_en_companion" },
};

/** The voice for a language: SARVAM_TTS_SPEAKER if it is set, else ours for this model, else the model's own. */
export const voiceFor = (bcp47: string): string | undefined => config.speech.ttsSpeaker ?? VOICES[config.speech.ttsModel]?.[bcp47];

/** Text to speech. Returns WAV audio. */
export async function tts(text: string, bcp47: string): Promise<Buffer> {
  if (!enabled.sarvamSpeech) throw new NotConfigured("Sarvam speech");
  const res = await speech("/text-to-speech", () => ({
    method: "POST",
    headers: { "api-subscription-key": config.speech.apiKey!, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: bcp47,
      model: config.speech.ttsModel,
      ...(voiceFor(bcp47) ? { speaker: voiceFor(bcp47) } : {}),
      pace: config.speech.ttsPace,
    }),
  }));
  if (!res.ok) await fail(res, "text-to-speech");
  const data = (await res.json()) as { audios?: string[] };
  if (!data.audios?.[0]) throw new Error("Sarvam text-to-speech returned no audio");
  return Buffer.from(data.audios[0], "base64");
}

/** Speech to text. Accepts what the browser records (WebM) as well as WAV and MP3. */
export async function stt(audio: ArrayBuffer, contentType: string, bcp47: string): Promise<{ text: string; language?: string }> {
  if (!enabled.sarvamSpeech) throw new NotConfigured("Sarvam speech");
  // Chrome records WebM, Safari records MP4. The name tells Sarvam which one it has been sent.
  const ext = /wav/.test(contentType) ? "wav" : /mp4|m4a|aac/.test(contentType) ? "m4a" : /mpeg|mp3/.test(contentType) ? "mp3" : /ogg/.test(contentType) ? "ogg" : "webm";
  // Chrome says "audio/webm;codecs=opus". Sarvam refuses a type with anything after the ";".
  const type = contentType.split(";")[0].trim() || "audio/webm";
  const res = await speech("/speech-to-text", () => {
    const form = new FormData();
    form.append("file", new Blob([audio], { type }), `speech.${ext}`);
    form.append("model", config.speech.sttModel);
    form.append("language_code", bcp47);
    return { method: "POST", headers: { "api-subscription-key": config.speech.apiKey! }, body: form };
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
  who: string;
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
          // The agent's own first line is {{opening}}, so it says our sentence even if the
          // override below is ever dropped. Its defaults name no tablet.
          opening: opts.script.opening,
          reply_who: opts.script.who,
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
