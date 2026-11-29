# Dawa Li? (दवा ली?)

A phone call that tells older patients who cannot read which tablet to take, in their own
language, and tells the family when a dose is missed.

Voice is the main way in at both ends. The plan is recorded by speaking at the hospital
pharmacy, and the patient answers the daily call by saying "haan".

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, Healthcare track.

| At the pharmacy | The daily call | The family's view |
| --- | --- | --- |
| ![The pharmacy page, set to Hindi, taking two dictated medicines one by one](docs/screens/counter.png) | ![The on-screen keypad phone asking "Dawa le li?": spoken in Hindi, shown in English](docs/screens/phone.png) | ![The family page with today's doses and an alert](docs/screens/family.png) |

## Run it

```bash
docker compose up --build
```

Then open <http://localhost:8080> in Chrome. No keys and no `.env` file are needed: it uses
the browser's own speech and an on-screen keypad phone. The first page says what the
product is and shows its three steps; its button, **Try the live demo**, opens the
patient's phone.

## Try it in three minutes

Nothing here needs a microphone: every question can also be answered by tapping. The home
page shows the same steps.

The app opens in English. The switch at the top right of every page changes the whole app
to हिन्दी: everything it says or shows as a sentence is in that one language, and the pharmacy
page speaks and listens in it. A call is always spoken in the patient's own language.

1. **The daily call.** Open <http://localhost:8080/phone/sample>. The page leads you one
   step at a time. The clock is frozen at 7:55 am. Press **8:00 am** and the on-screen
   keypad phone rings. Press **Answer**. It names the strip and asks "क्या आपने दवा ले ली?" in
   Hindi, and the screen shows what it says. Say "haan", or tap **Yes**.
2. **The other answers.** Press **Hear another call**, pick the next time, and try
   **Stay silent**, "abhi nahi" or "chakkar aa raha hai". Silence is never a yes; "not yet"
   brings a second call 30 minutes later (the page then offers **+30 min**); feeling unwell
   tells the family at once. **All controls**, at the top right of the page, lays out the
   whole demo clock, the practice call and **Reset demo**.
3. **The family's view.** Open <http://localhost:8080/family/sample>: today's doses, alerts,
   the tablets that should be left, and what was said on each call.
4. **The pharmacy.** Open <http://localhost:8080/counter> (**Pharmacy** in the menu) and record a plan by voice, or
   press **Try a sample** at each step. The plan is saved only after it is read back and
   confirmed, and a practice call then rings on the phone page.
5. **The whole prescription in one go.** Choose **हिन्दी** at the top right, so the pharmacy
   page listens in Hindi. At the medicine step, put the cursor in the text box and dictate with
   a tool that types for you (the box is built for Wispr Flow), or paste: "Sugar ki goli
   subah aur raat ek-ek, khane ke baad. BP ki goli subah ek, khali pet. Raat ko aadhi goli,
   khane ke baad." The page takes the three medicines one by one, and each is still marked,
   read back and confirmed on its own.

Use Chrome or Edge on a laptop. Firefox can speak but cannot listen, so there you tap.

## How it works

1. **At the hospital pharmacy, once a month.** A family member opens the page. The medicine
   giver explains each strip aloud. The page listens, the family marks each strip, the page
   reads the plan back, and it is saved only after "sahi hai".
2. **At home, every day.** The patient's keypad phone rings at medicine time, and a woman's
   voice says: "Ek lakeer wale patte se ek goli leni hai, khane ke baad. Kya aapne dawa le
   li?" He says "haan".
3. **The family** sees today's doses and is told about a missed dose, a parent who feels
   unwell, and tablets that are running out.

The patient installs nothing. His phone only has to ring.

## Where the voice comes from

| Job | With no keys | Optional |
| --- | --- | --- |
| Hearing the medicine giver at the pharmacy | The browser's own listening, or typing and tapping | Wispr Flow, an app on the device that types what is said into the page's text box (no key). Sarvam speech-to-text (`SARVAM_API_KEY`) |
| Speaking to the family and the patient | The browser's own voice | Sarvam text-to-speech (`SARVAM_API_KEY`) |
| Calling the patient | A keypad phone drawn on the screen | A real call through Sarvam Voice Agents (`SARVAM_AGENT_API_KEY` and its ids) |

With the Sarvam key set, the page records each answer and Sarvam writes it down. A phone
number can be said in one go or in two halves: the page keeps the digits it has heard. On a
weak connection a request is tried again, and after 12 seconds the page says the answer
could not be read; it does not hang.

The words are turned into doses by fixed rules with tests, not by an AI model, so the same
words always give the same plan. When the words are unclear the page asks again; it does
not guess. Every sentence the patient hears is fixed text in a language file
(`packages/core/src/packs/`).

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
DEMO_MODE=false COUNTER_PIN=2468 docker compose up --build -d
```

- The clock is the real time. Calls go out at 8:00 am, 2:00 pm and 9:00 pm, India time.
- There is no sample patient, no sample answer and no reset: only plans recorded at the pharmacy.
- A plan's pages open only from its own link, which cannot be guessed. Nobody can list the patients.
- With `COUNTER_PIN` set, the pharmacy page asks for that PIN before a plan can be recorded.
- With the Sarvam calling keys and the pharmacy PIN set, the patient's own phone rings.
  Otherwise the phone on the screen rings: a pharmacy page that anyone can use never rings a real phone.
- Put it behind HTTPS (any host that runs a Docker container), and set `PUBLIC_URL` to that
  address. A phone's browser gives a page its microphone only on an `https` address.

It is still a prototype: one shared PIN is the only sign-in, and the data is one file.

## Put the demo on a live link

`render.yaml` deploys the demo to Render's free plan, in demo mode and with no keys. Open
<https://render.com/deploy?repo=https://github.com/palfalgun/dawa-li>, sign in and confirm.
The address it gives is `https`, so a phone's microphone works there. The free plan keeps
no files, so every restart begins again from the sample patient, and an app that nobody has
opened for 15 minutes takes about a minute to wake.

## What it never does

- Give medical advice, or change a dose.
- Count silence or an unclear answer as "yes".
- Let an AI model write what the patient hears. Every sentence is fixed text.
- Save a plan that was not read back and confirmed.

`CONTEXT.md`, section 5.7, has all seven rules.

## Status

A working prototype, not a medical device, and not for use with real patients yet.

- Built: the pharmacy page, the on-screen phone, the family page, Hindi and English, demo
  mode and live mode. 278 automated tests cover the dose rules, the answer sorter, the
  pharmacy conversation, the calls and the server. Every push starts the app with Docker
  and no keys.
- Not done yet: a call to a keypad phone (real calls have rung a smartphone and said our
  sentences word for word), a run with Wispr Flow itself on the pharmacy page, a trial with real patients
  and caretakers, and a sign-in for each person.

`CONTEXT.md` has the full design, the task list and the decisions.

## Develop

```bash
npm install
npm run dev     # server on :8080, pages on :5173
npm test        # the call logic, in Hindi and English, and the server with no keys
```

## Credits

The name that changes on the first page is adapted from "Text Rotate" in
[Fancy Components](https://github.com/danielpetho/fancy) by Daniel Petho, which is under
the MIT licence.

The capsule on the first page is after the one in the
[Pestle Pharmacy Hero](https://21st.dev/@kedhareswer/components/pestle-pharmacy-hero) by
Kedhareswer Naidu, which is under the MIT licence. There a capsule drops in and opens; ours
drops in and closes. The drawing is our own.
