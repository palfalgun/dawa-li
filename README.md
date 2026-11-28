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

To switch on Sarvam speech and real phone calls, copy `.env.example` to `.env` and fill it in.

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
