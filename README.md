# Dawa Li? (दवा ली?)

A phone call that tells older patients who cannot read which tablet to take, in their own
language, and tells the family when a dose is missed.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, Healthcare track.

## Run it

```bash
docker compose up --build
```

Then open <http://localhost:8080> in Chrome. No keys and no `.env` file are needed: it uses
the browser's own speech and an on-screen keypad phone.

## Try it in three minutes

Nothing here needs a microphone: every question can also be answered by tapping.

1. **The daily call.** Open <http://localhost:8080/phone/sample>. The clock is frozen at
   7:55 am. Press **8:00 am** and the on-screen keypad phone rings. Press **Answer**. It
   names the strip and asks "दवा ली?". Say "haan", or tap **हाँ**.
2. **The other answers.** Press **Reset demo**, ring it again, and try **Stay silent**,
   "abhi nahi" or "chakkar aa raha hai". Silence is never a yes; "not yet" brings a second
   call 30 minutes later (press **+30 min**); feeling unwell tells the family at once.
3. **The family's view.** Open <http://localhost:8080/family/sample>: today's doses, alerts,
   the tablets that should be left, and what was said on each call.
4. **The counter.** Open <http://localhost:8080/counter> and record a plan by voice, or
   press **Try a sample** at each step. The plan is saved only after it is read back and
   confirmed, and a practice call then rings on the phone page.
5. **The whole prescription in one go.** At the medicine step, put the cursor in the text
   box and dictate with a tool that types for you (the box is built for Wispr Flow), or
   paste: "Sugar ki goli subah aur raat ek-ek, khane ke baad. BP ki goli subah ek, khali
   pet. Raat ko aadhi goli, khane ke baad." The page takes the three medicines one by one,
   and each is still marked, read back and confirmed on its own.

Use Chrome or Edge on a laptop. Firefox can speak but cannot listen, so there you tap.

## Keys (all optional)

| Without any key | With keys in `.env` |
| --- | --- |
| The browser's own Hindi and English speech | Sarvam speech: `SARVAM_API_KEY` |
| A keypad phone drawn on the screen | A real call to a real phone through Sarvam Voice Agents: `SARVAM_AGENT_API_KEY` and its ids |

Copy `.env.example` to `.env` and fill it in; it explains each line. A page that needs a
missing key says "key not set". The sample patient's phone number is made up, so the
server never rings it, with or without keys.

## Run it for real

Demo mode is the default, so the app can be tried with nothing set up. Live mode runs it as
it would run for real, with nothing made up:

```bash
DEMO_MODE=false docker compose up --build -d
```

- The clock is the real time. Calls go out at 8:00 am, 2:00 pm and 9:00 pm, India time.
- There is no sample patient, no sample answer and no reset: only plans recorded at the counter.
- A plan's pages open only from its own link, which cannot be guessed. Nobody can list the patients.
- With the Sarvam calling keys set, the patient's own phone rings. Without them, the phone on the screen.
- Put it behind HTTPS (any host that runs a Docker container), and set `PUBLIC_URL` to that
  address. A phone's browser gives a page its microphone only on an `https` address.

It is still a prototype: there is no sign-in yet, and the data is one file.

## How it works

1. **At the medicine counter, once a month.** A family member opens the page. The medicine
   giver explains each strip aloud. The page listens, the family marks each strip, the page
   reads the plan back, and it is saved only after "sahi hai".
2. **At home, every day.** The patient's keypad phone rings at medicine time: "Ek lakeer
   wale patte se ek goli, khane ke baad. Dawa li?" He says "haan".
3. **The family** sees today's doses and is told about a missed dose, a parent who feels
   unwell, and tablets that are running out.

## What it never does

- Give medical advice, or change a dose.
- Count silence or an unclear answer as "yes".
- Let an AI model write what the patient hears. Every sentence is fixed text.

## Status

A working prototype, not a medical device, and not for use with real patients yet.
`CONTEXT.md` has the full design, the task list and what is built so far.

## Develop

```bash
npm install
npm run dev     # server on :8080, pages on :5173
npm test        # the call logic, in Hindi and English, and the server with no keys
```
