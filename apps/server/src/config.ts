import path from "node:path";

/*
 * Settings come from environment variables. Every one is optional: with none set, the app
 * still starts and the whole demo works with the browser's speech and the on-screen phone.
 * See .env.example for the list.
 */

for (const file of [".env", "../../.env"]) {
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // no .env file here: that is fine
  }
}

/** A setting, or undefined when it is empty or still the placeholder from .env.example. */
const env = (name: string): string | undefined => {
  const value = process.env[name]?.trim();
  if (!value || /^your-/.test(value) || /X{6,}/.test(value)) return undefined;
  return value;
};

export const config = {
  port: Number(env("PORT") ?? 8080),
  dataDir: path.resolve(env("DATA_DIR") ?? "data"),
  /** Demo mode freezes the clock so calls only fire when you move it. Set DEMO_MODE=false to use real time. */
  demoMode: env("DEMO_MODE") !== "false",
  /** The patient's time zone as minutes ahead of UTC. India is +330. */
  tzOffsetMin: Number(env("TZ_OFFSET_MIN") ?? 330),
  /** Public address of this server, needed only for Sarvam's call-result webhook. */
  publicUrl: env("PUBLIC_URL"),
  /**
   * Live mode only. With a PIN set, only someone who knows it can record a plan, and only
   * then are real phones rung: a plan makes this server call a number every day.
   */
  counterPin: env("COUNTER_PIN"),

  /** Sarvam speech APIs: speech-to-text and text-to-speech. */
  speech: {
    apiKey: env("SARVAM_API_KEY"),
    sttModel: env("SARVAM_STT_MODEL") ?? "saaras:v4",
    ttsModel: env("SARVAM_TTS_MODEL") ?? "bulbul:v4-flash",
    /** One voice for every language. Left out, each language gets our own choice for the model (sarvam.ts). */
    ttsSpeaker: env("SARVAM_TTS_SPEAKER"),
    /** The calling agent's pace (1 is the voice's own speed), so the pages and a real call sound the same. */
    ttsPace: Number(env("SARVAM_TTS_PACE") ?? 1.1),
  },

  /** Sarvam Voice Agents: real phone calls. */
  agent: {
    apiKey: env("SARVAM_AGENT_API_KEY"),
    orgId: env("SARVAM_ORG_ID"),
    workspaceId: env("SARVAM_WORKSPACE_ID"),
    appId: env("SARVAM_APP_ID"),
    appVersion: Number(env("SARVAM_APP_VERSION") ?? 1),
    connectionId: env("SARVAM_CONNECTION_ID"),
    agentPhone: env("SARVAM_AGENT_PHONE"),
  },
};

/** What is switched on. The pages show "key not set" for anything that is false. */
export const enabled = {
  sarvamSpeech: Boolean(config.speech.apiKey),
  sarvamCalls: Boolean(
    config.agent.apiKey && config.agent.orgId && config.agent.workspaceId && config.agent.appId && config.agent.connectionId && config.agent.agentPhone,
  ),
};
