import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { app, serveWeb } from "./app";
import { config, enabled } from "./config";
import { tick } from "./engine";
import { load } from "./store";
import { prepareAll } from "./voice";

load();
tick();
// The schedule: every few seconds, start any call that is due.
setInterval(tick, 5_000);

// In the built app the pages sit in ./public next to this file. In development Vite serves them.
const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = process.env.WEB_DIR ? path.resolve(process.env.WEB_DIR) : path.join(here, "public");
if (fs.existsSync(webDir)) serveWeb(webDir);

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Dawa Li? is running at http://localhost:${info.port}`);
  console.log(`  clock:        ${config.demoMode ? "demo (frozen, moved by hand)" : "live"}`);
  console.log(`  speech:       ${enabled.sarvamSpeech ? "Sarvam" : "browser (SARVAM_API_KEY not set)"}`);
  console.log(`  phone calls:  ${enabled.sarvamCalls ? "Sarvam Voice Agents" : "on-screen phone (Sarvam agent keys not set)"}`);
  if (!config.demoMode) console.log(`  pharmacy:     ${config.counterPin ? "asks for the PIN" : "open to anyone (COUNTER_PIN not set), so no real phone is rung"}`);
  // Every sentence the calls and the pharmacy will need, made ahead in the calling agent's voice.
  prepareAll();
});
