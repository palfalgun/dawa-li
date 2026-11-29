# Dawa Li? Project context

**This file is the single source of truth for the project.** Every person and every AI
coding session reads it before doing anything. Whoever changes a decision, a data shape, a
route, a setting, the folder layout or the status of a task updates this file in the same
commit, and adds a line to section 9.

Last updated: 30 Nov 2026, 4:15 am IST (the demo video is built by script; only the real-call clip is still to record. a check of the whole site found four small faults, now fixed (section 9). the demo call is spoken exactly as the rest of the
app, with no phone-line filter, at the agent's pace, and every sentence is made ahead. The
whole site follows the one language switch, labels included; the phone page has a two-way
switch, "Step by step" or "All controls". At the pharmacy, "Tap to speak" leads into Wispr
Flow where the page has no microphone of its own. The idea deck has its team page and a
confirmed go-to-market plan; it still waits for a true line on how Wispr Flow was used).

---

## 1. What we are building

**Dawa Li?** ("Did you take your medicine?") is a phone call that tells older patients who
cannot read which tablet to take, in their own language, and tells the family when a dose
is missed.

- **Once a month, at the hospital medicine counter:** a family member opens a web page on
  their smartphone. The medicine giver explains each medicine aloud, as they already do. The
  page listens, the family marks each strip, the page reads the plan back, and it is saved
  only after the medicine giver says "sahi hai".
- **Every day, at home:** the patient's ordinary keypad phone rings at medicine time. A
  voice names the marked strip and the number of tablets, then asks "Dawa le li?". He only has
  to say "haan".
- **The family** sees today's doses, and is told when a dose is missed, when the patient
  says he feels unwell, and five days before the tablets run out.

It is mainly for older patients on daily tablets (BP, diabetes) who cannot read and have
only a keypad phone. It also works on a smartphone, because the reminder is an ordinary call.

## 2. The hackathon

Scaler × Wispr Flow, "India Runs on Voice", Healthcare track. This repo is our Round 2 build.
The official page is <https://hackos.scaler.com/wispr/>; its dashboard has the Round 2 brief
and the build rules.

| What we submit | Rule |
| --- | --- |
| Public GitHub repo (this one) | Must start with `docker compose up` and show its main screen with **no `.env` and no real keys**. A feature that needs a key may show "key not set". `.env.example` lists every variable. |
| YouTube demo | At most 3 minutes, public or unlisted. |
| Pitch deck PDF | At most 30 pages and 10 MB. Only the text is read. Must cover: problem and solution, addressable market, third-party services (voice providers, models, APIs) with their cost or availability risks, go-to-market plan. |
| Live link | Optional, a small bonus. |

- The product must be **voice-first**: end users give it input by voice.
- **Deadline: 30 Nov 2026, 11:59 pm IST** (the dashboard; the landing page still says
  29 Nov, so trust the logged-in dashboard). One submission per team, final once verified.
  Results on 2 Dec.
- **Wispr Flow** is the sponsor. The organisers ask for a voice-first product that is
  "built hands-free with Wispr Flow": we dictate to our coding tools while building. They
  do not ask for Flow inside the product, and no scoring weights for Round 2 are
  published. Round 3 is judged in front of Wispr's leadership. Section 5.8 says how we use it.
- Round 3 (finale, 13 Dec) continues the same idea.
- **Our own schedule:** all code on 28 Nov. Test that night and on the morning of 29 Nov.
  Record and upload the video on 29 Nov. Deck and submission by the evening of 30 Nov.

## 3. Who does what

**From the evening of 29 Nov, Falgun's session builds both tracks.** The teammate had stopped
building, and came back late that night with the changes below, so two sessions push to
`main` again: pull before every task. The table still shows which files belong together and
which are shared.

**Late on 29 Nov the teammate's session made four changes**, after running the app: one
language switch for the whole app (section 5.9), a modal in place of the browser's
pop-ups, the on-screen phone drawn in a hand, and the home page as a landing page, which
opens on the call's question beside a capsule that comes together (section 9). They touch
`ui.tsx`, `main.tsx` and all four pages, and the teammate pushes them straight to `main`:
pull before changing those files again.

**On 30 Nov the same session changed the phone page** (`Phone.tsx`): it now leads a first
visitor one step at a time, and its controls are behind "All controls" (section 6). It also
gave every page the one wide frame (`Shell` in `ui.tsx`). **Whoever records the video:** open
"All controls" once on the phone page, and the page is as the script knows it.

| Track | Owner | Owns these files |
| --- | --- | --- |
| **Calls** | Falgun | `apps/web/src/pages/Phone.tsx`, `apps/server/**`, `packages/core/src/callFlow.ts`, `classify.ts`, `schedule.ts` |
| **Counter and family** | Falgun since 29 Nov (the teammate built C1 to C5) | `apps/web/src/pages/Counter.tsx`, `Family.tsx`, `packages/core/src/parse.ts`, `cues.ts`, `counterFlow.ts` |
| **Shared** | both, in small separate commits | `packages/core/src/types.ts`, `api.ts`, `index.ts`, `packs/*`, `apps/web/src/components/ui.tsx`, `apps/web/src/voice/speech.ts`, `apps/web/src/api.ts`, this file |

The task list for each track is in section 8.

## 4. How we work

1. **Read this file first.** Then read the files your track owns.
2. **Keep this file true.** Update it in the same commit as the change. Put the date and one
   line in section 9. Tick tasks off in section 8.
3. **One person per Claude session.** Each session works on its own branch (`calls`,
   `counter`) and merges into `main` when a piece works. Pull `main` before each new task.
4. **`main` must always work:** `npm test`, `npm run typecheck` and
   `docker compose up --build` all pass before a merge.
5. **Stay in your track's files.** A change to a shared file goes in its own small commit,
   and you tell the other person to pull.
6. **The repo is public.** Never commit `.env`, a key, a phone number of a real person, or
   anything about a real patient.
7. **Test voice in Chrome on a laptop** at `http://localhost:8080`. A cloud session has no
   microphone.
8. The safety rules in section 5.7 are not up for change without both owners agreeing.
9. **Commits:** each person commits under their own GitHub name (`falgunPal`, `adi-ray`),
   never as Claude, with a one-line message and no attribution lines. `CLAUDE.md` has the
   exact git settings.
10. **How the two sessions share this file.** Sessions do not share memory, even on the
    same account. This file travels through GitHub only: commit and push every change to
    it straight away, and pull before each task. A change that sits unpushed, or on a
    branch that is not merged into `main`, is invisible to the other session.

## 5. The product in detail

### 5.1 People

- **Patient:** 60 to 80, often in a village, cannot read, keypad phone, speaks softly.
- **Family member:** the son or daughter with a smartphone. Often lives in another city.
- **Medicine giver:** the person at the hospital medicine counter. Busy, speaks fast, mixes
  Hindi and English ("BD", "1-0-1").
- **Helper (optional):** someone at home who gives the medicine. Calls can go to them.

### 5.2 At the counter

**On screen this place is the pharmacy.** The menu says "Pharmacy", the home page says
"Hospital pharmacy", and every sentence the pages and the README show says "at the
pharmacy", "the pharmacy page" and "pharmacy PIN". The code, the page's address
(`/counter`), the setting `COUNTER_PIN`, the picture `docs/screens/counter.png`, the name
of the track and the rest of this file still say "counter". They mean the same place.
Write "pharmacy" in anything a user reads.

1. Patient's mobile number, said aloud, read back, confirmed. Then what the family calls
   the patient ("Papa", "Maa"), by a tap.
   - The number can be said in one go or in parts. The page keeps the digits it has heard,
     says them back ("9 8 7 6 5. Aage boliye.") and listens for the rest. The whole number
     said again takes the place of a part; "galat" drops the part.
   - It reads digits in Hindi or English, "double seven", "triple nine", and pairs
     ("ninety eight"), with or without "+91" or "0" in front (`phoneDigits`, `wholeNumber`).
   - More digits than a number has are never cut to fit: the number is asked for again.
2. Patient's language.
3. **Pehchaan:** "How does the patient recognise medicines?" (section 5.6).
4. For each medicine, up to five:
   - The medicine giver says when and how much. Rules turn that into doses
     (`parseDose`). If the time of day was not said, the page asks.
   - A medicine that is not taken every day (weekly, on alternate days, on named days,
     only when needed) is left out. The plan only holds daily doses, and "once a week"
     must never become "every morning".
   - The family marks the strip, or describes it, depending on the pehchaan.
   - The page reads that medicine back. "Sahi hai" keeps it, "galat" records it again.
   - The medicine giver can also say all the medicines in one go, for example into the
     page's text box with a dictation tool (section 5.8). The page splits the words into
     medicines (`splitMedicines`), says which one it is on ("Yeh dawa: subah ek goli ..."),
     and takes them one by one. Each is still marked, read back and confirmed on its own.
     Saying "agli dawa" between two medicines makes the split certain.
   - The page asks again, and never guesses, when the words take something back ("subah
     ek goli, nahi nahi, do goli"), run two medicines together without a break, or give
     numbers it cannot match to the times of day.
5. The whole plan is read back. The medicine giver says "sahi hai". Only then is it saved.
   It cannot be confirmed until the page has read all of it aloud.
   If the counter is too busy, the family can check it against the prescription instead,
   and the plan is marked `confirmedBy: "family"`.
6. A practice call goes to the patient's phone (section 5.4).

The page speaks to the family, and listens, in the **app's language** (Hindi or English,
section 5.9). The start screen asks for it before Start, because the medicine giver has to
speak that language: a counter set to English does not understand "subah ek goli". That is
separate from the patient's language, which is the language of the calls. A look or a
purpose in the family's own words is spoken on the call as given, so the page listens for
it in the patient's language.

Shorthand the parser understands: `1-0-1` means morning, afternoon, night, and each number
is how many tablets (1 = take one, 0 = take none). `OD` once a day, `BD` twice a day,
`TDS` three times a day, `HS` at bedtime.

### 5.3 The reminder call

Calls go out at **08:00, 14:00 and 21:00**, only for the times the plan has a tablet at.

> "Namaste ji. Subah ke aath baj gaye hain, dawa ka samay ho gaya hai. Abhi do dawa leni
> hain. Ek lakeer wale patte se ek goli, khane ke baad. Aur do lakeer wale patte se bhi ek
> goli, khane se pehle. Kya aapne dawa le li?"

The call is spoken by a woman, and its sentences are written the way someone talks to an
elder on the phone, not the way a list is read out:

- Wherever a sentence says "I", it is in the feminine form ("bata rahi hoon", "phone karungi").
- One medicine is one whole sentence: "Teen lakeer wale patte se ek goli leni hai, khane ke
  baad." Two or more are counted first ("Abhi do dawa leni hain") and then run on, the last
  joined with "aur ... bhi".
- **Every strip still gets a sentence of its own with its own number of tablets.** The
  listener cannot read, and must never have to work out which number goes with which strip.
- To someone who gives the medicine the same sentences say "deni hain" and "dawa de di?".
- It is still fixed text, built from the plan by `call.dose`, `call.doseCount` and
  `doseLines`. No model writes it (safety rule 3).

The first call a patient ever answers also says that this is a computer helper set up by
the family. What he says is sorted into five kinds, checked in this order:

| Kind | Examples | What the call does |
| --- | --- | --- |
| **Unwell** | "chakkar aa raha hai", "do baar kha li", "galat goli" | "Aap ghabraiye mat. Main abhi aapke parivaar ko khabar kar rahi hoon. Doctor ko zaroor dikhaiye." Family is told at once. Always wins, even after a "haan". |
| **Repeat** | "kya?", "kaun si goli?", and picking up the phone: "hello?", "haan ji, boliye" | "Ji, phir se batati hoon", then the strips again, at most twice. A greeting is never a yes. |
| **Later** | "abhi nahi", "nahi li", "leta hoon" | "Koi baat nahi. Main aadhe ghante mein phir phone karungi." Any "no" beats a "yes". |
| **Yes** | "haan", "le li" | "Bahut accha. Apna dhyan rakhiyega. Namaste." Dose marked `said_yes`. |
| **Unclear** | anything else, noise, silence | Asks once more in the simplest words, then ends the call. |

Rules for trying again (`RULES` in `types.ts`):

- "Later": call again after 30 minutes, at most twice. A third "later" tells the family.
- Unclear, or not picked up: call again after 10 minutes. After two failed tries, the family
  is told and the dose is marked missed.
- A dose still open three hours after its time is marked missed.
- **Silence is never a yes.** A "yes" the speech recogniser was unsure about (confidence
  below 0.5) is asked again.

### 5.4 The practice call

The first call after a plan is saved. For each medicine: "Ek lakeer wala patta haath mein
uthaiye. Mil jaye to haan boliye." If he cannot find one, the family is told before any
real dose. This is our answer to "what if he does not understand the marks?".

### 5.5 What the family sees

Today's doses for each medicine and time, alerts, the days of supply left, how many tablets
should be left in each strip if every dose was taken, and the call log with what was said.
The screen says **"said yes"**, never "taken": a yes on the phone is not proof.

### 5.6 Pehchaan: how a medicine is recognised

Indian studies show most patients go by how a tablet or its pack looks, not by its name,
and many who never went to school rely on someone else (section 11). So the family chooses.

| Kind in code | What the call says | Notes |
| --- | --- | --- |
| `lines` | "ek lakeer wale patte se" | Pen lines we add. Black or blue, never red: a printed red line already means "prescription only". |
| `colour` | "laal nishaan wale patte se" | A colour mark we add. Eight colours. |
| `bands` | "do rubber band wale patte se" | By touch, for weak eyesight. Our own idea, not from a study. |
| `box` | "subah wale dibbe ke har patte se" | A box per time of day. Every strip in a box must have the same number of tablets (`fitsBox`); one that differs gets pen lines instead. |
| `look` | "chhoti safed goli" | The family's own words. Looks change when the supplier changes, so re-ask at each refill. |
| `purpose` | "sugar ki goli" | What it is for. |

Also: `patient.callTo = "helper"` sends the call to whoever gives the medicine ("Papa ko
subah ki dawa de dijiye"). **Not built:** recognising by name (a recording of a person
saying the name). It waits for the doctor's opinion.

Three rules: **ask, then check** (the practice call). **No twins:** two medicines can never
share a description (`clashes`, also enforced by the server), nor be said in the same words
on a call, whichever language they were given in (`soundsTheSame`). **We add the mark
where we can**, because it stays the same when the tablet's look changes.

### 5.7 Safety rules

The product never:

1. Gives medical advice, or says to take, skip or double a tablet beyond the confirmed plan.
2. Changes a dose or a time.
3. Lets an AI model write what the patient hears. Every sentence is fixed text from a
   language pack. An AI model may only help read the medicine giver's speech, and that is
   always read back and confirmed by a person.
4. Recognises or generates a medicine's name.
5. Counts silence, noise or an unclear answer as "yes".
6. Pretends to be a person.
7. Saves a plan that was not read back and confirmed.

### 5.8 Wispr Flow at the counter

Wispr Flow is a dictation app: it types what you say into whichever text box has the
cursor. What we learned on 29 Nov (the sources are in Falgun's research folder, outside
this repo):

- **Its API is closed.** Wispr's live API docs say "We currently aren't offering the API
  service. We have an exclusive set of partners that we work with and aren't taking new
  partnerships at the moment." Nothing offers hackathon teams a key, so our server cannot
  call Flow.
- **The app needs no key.** It runs on Android 13 or newer, iPhone (iOS 18.3 or newer), Mac
  and Windows. There is no Linux app. Both track winners of Wispr's "No Hands" hackathon
  (October 2026) made Flow the voice input of their product this way.
- **How the app behaves** (from Wispr's help pages; nobody on the team has tried it on a
  device yet):
  - The words arrive in one piece after the person stops speaking. Nothing presses Send.
  - On Android the Flow bubble is hidden in phone-number and numeric boxes, and the iPhone
    keyboard switches away in them. A box for dictation must be a plain text box.
  - "Hinglish" has to be chosen by hand in Flow and comes out in Latin letters ("subah ek
    goli"). "Hindi" comes out in Hindi script. Android has no auto-detect.
  - Flow rewrites what was said: it drops fillers and self-corrections, writes numbers as
    digits and makes lists. On Android this cannot be switched off.
  - It is free with a weekly word limit. Pro in India is ₹400 a month, or ₹320 a month
    billed yearly.

**Why Flow at the counter.** A medicine counter is busy and loud, and the medicine giver
says more than the doses: greetings, asides, corrections. Flow is the layer that listens
through that and writes down clean words. Our own rules then turn those words into doses,
and the read-back and "sahi hai" stay the check on both.

**Website now, app later.** For the prototype the product is a website that does everything
the app would do. Later it becomes an app that one caretaker in the family installs. The
patient installs nothing: his keypad phone only has to ring. In the prototype Flow is a
separate app on the caretaker's phone and types into our page. Whether the later app can
have Flow built in depends on Wispr opening its API; until then Flow sits beside it.

**How we use it**

1. We build by voice with Flow where we can, and the README, the video and the deck say
   truthfully how.
2. At the counter the Flow app is one more way to speak. The person puts the cursor in the
   page's text box and dictates; the page turns the words into doses, reads them back and
   waits for "sahi hai", exactly as with its own microphone. The page reads the words in the
   app's language, so Hindi or Hinglish dictation needs the app set to हिन्दी (section 5.9).
   Nothing depends on Flow: the browser's listening, Sarvam and tapping all stay. The box is
   a plain text box of several lines. Words that land in it several at once (dictated or
   pasted) are sent by the page itself after about a second and a half, because nothing
   presses Send for a dictation tool; typing still waits for Send. While the cursor is in
   the box the page's own microphone stays off. No step has a number keypad, the phone
   number included, because Flow's bubble hides in number boxes.
3. Flow is used only where a person hears a read-back (safety rule 3). It is never used for
   the patient's answer on a call.
4. The deck lists Flow as a third-party service with its risks: the app must be on the
   device, the free plan has a weekly limit, the API is closed, it rewrites speech, and
   its "improve the model" setting is on by default.

**"Tap to speak" and Flow.** A page cannot start Flow: Flow shows its bubble only for a
text box that has the cursor in it. And a phone that opens the laptop's address on the same
Wi-Fi gets no microphone for the page at all: a browser gives a page its microphone only on
an `https` address or on `localhost` (`ownMicPossible` in `pages/Counter.tsx`). So:

- Where the page can have no microphone of its own, "Tap to speak" puts the cursor in the
  text box. The person then taps Flow's bubble, speaks and taps its tick.
- From then on the page sends whatever lands in the box in one piece, one word or a number
  too. Typing, a letter at a time, still waits for Send.
- After each question that is spoken to, the page puts the cursor back in the box, so the
  bubble is there again. For a question answered by a tap it takes the cursor out, so no
  keyboard covers the answers.
- Where the page has its own microphone, "Tap to speak" is that microphone as before, and
  "Speak through Wispr Flow" beside it does the above. "Use this page's microphone" leads back.
- The one tap on Flow's own bubble cannot be taken away by a page.

**How ready the counter is for Flow's text.** We ran the parser on 1,016 sentences written
the way Flow is documented to write them (simulated; not Flow's real output). It read 628
correctly before 29 Nov and 819 after that day's fixes. Of the sentences in the page's own
language that the parser alone still gets wrong, 10 are whole prescriptions that the page
now splits into medicines and 19 are asked again; none is read back wrongly. No sentence
that was read correctly is asked again. The page was checked in Chrome with text put into
the box the way a dictation tool puts it in. **It has not been tried with Flow itself.** On 30 Nov Falgun opened the page on an Android
phone with Flow installed: Flow's bubble appeared beside the page's text box in Chrome.
Whether Flow's words reach the page, and what Flow writes, is not yet seen.

### 5.9 One language on screen

The app is shown in one language at a time, Hindi or English, chosen with one switch at the
top right of every page (`LanguageSwitch`, `useLanguage` in `ui.tsx`). The browser remembers
the choice. **It opens in English**, so that anyone who starts the app can read it.

- **What follows it:** every sentence the product says or shows. The counter's questions
  and read-backs, the answers to tap, the names of the medicines, the alerts, and what a
  call says on the phone page and in the family's call log. Nothing is shown in two
  languages at once any more.
- **The counter speaks and listens in it.** For Hindi or Hinglish at the counter, dictated
  or spoken, the app must be set to हिन्दी.
- **What does not follow it:** a call is always spoken in the patient's language. With the
  app in English the phone page says so, and shows what the call says in English. What
  the patient answered is shown as it was heard. A tapped answer sends the patient's own
  word ("हाँ"), whatever the button reads.
- **Labels, buttons and hints follow it too** (30 Nov). They are all in one file,
  `apps/web/src/words.tsx`, English and Hindi; a Hindi line missing for an English one fails
  the type check. The Hindi was written by the teammate's session and still wants a Hindi
  reader's review. The pharmacy's start screen has no switch of its own any more: it says
  which language the page speaks and listens in, and points to the one at the top right.
- **The patient's name** is stored once, as the calls say it ("पापा"). The pages show the
  six names the counter offers in the app's language (`PATIENT_LABELS`, `labelOf`), and put
  the name into English inside an alert's English text.

## 6. How it is built

One TypeScript project. One Docker container on one port. No database to install.

```
packages/core/      the brain: plain functions, no network, no browser. Shared by pages and server.
  src/types.ts        data shapes and the retry rules
  src/api.ts          what the server sends to the pages
  src/packs/hi.ts     Hindi: every sentence said and every word listened for
  src/packs/en.ts     English: same, and what a Hindi call says when the app is set to English
  src/packs/digits.ts the words a phone number is said in, shared by every language
  src/text.ts         folds Hindi spelling variants so matching is reliable
  src/phone.ts        a phone number said aloud -> digits      (phoneDigits, wholeNumber)
  src/parse.ts        medicine giver's words -> doses          (parseDose, splitMedicines, applyTimeAnswer)
  src/cues.ts         pehchaan                                 (CUE_OPTIONS, clashes, fitsBox, nextCount)
  src/classify.ts     patient's words -> one of five kinds     (classify, confirms, wantsMore)
  src/callFlow.ts     the reminder and practice calls          (begin, onHeard, judge, callScript)
  src/counterFlow.ts  the conversation at the counter          (counterStart, counterAnswer, counterPlan)
  src/schedule.ts     dates, supply, tablets left
  test/               247 tests: sentences in Hindi and English, call paths, the counter conversation
apps/server/        Hono server, bundled into one file
  src/config.ts       settings from environment variables, all optional
  src/store.ts        data in one JSON file, the clock, the sample patient
  src/engine.ts       runs calls and the schedule; real calls through Sarvam
  src/sarvam.ts       everything that talks to Sarvam
  src/app.ts          the HTTP API, and serving the built pages
  test/api.test.ts    31 tests: a morning dose end to end with no keys; real calls with Sarvam stubbed; live mode
apps/web/           React, Vite, Tailwind 4
  src/pages/          Home, Counter, Family, Phone (all built)
  src/components/ui.tsx   Shell, Button, Chip, Said, MicButton, CueMark, MedicineCard,
                          LanguageSwitch and useLanguage (section 5.9), useDialog (the modal)
  src/components/Steps.tsx  the three steps on the home page, with a picture for each
  src/components/TextRotate.tsx  a word that changes in place: the name on the home page
  src/components/Capsule.tsx  our own drawing of a capsule, which comes together there
  src/assets/steps/       those pictures: our own screens, in Hindi and in English
  src/voice/speech.ts     speak() and listen(): Sarvam, or the browser, or captions only
  src/api.ts              every call to the server
```

**Movement** on the pages comes from one library, `framer-motion`: each page eases in, the
language switch's pill slides, and the home page's pictures arrive in pieces. It is kept
small and short. Someone who has asked their device for less movement gets none of the
sliding or growing (`MotionConfig reducedMotion="user"` in `main.tsx`, and `useReducedMotion`
where a size is animated). Nothing waits hidden for an animation to show it.

**One thing moves by itself:** the name on the home page's first screen changes every 2.6
seconds (`Asked` in `Home.tsx`). Whatever moves by itself can be made to stand still. The
name rests while the pointer is on its line and while the line is off the screen. A button
that the Tab key brings into view stops it. For someone who has asked their device for
less movement it never starts.

**One more thing breathes:** the picture of the chosen step grows and shrinks by about one
part in a hundred, slowly. Not for someone who has asked for less movement.

**The capsule on the home page moves once** (`Capsule.tsx`): its body drops in and lands
on its shadow, its cap comes down and closes it, and it rests whole, in under two seconds.
Where it is not yet on the screen, on a phone, it lies there open, a whole picture, and
closes when it is scrolled to. It changes neither its size nor its place, so it pushes
nothing. With less movement asked for it is simply whole.

**Scrolling moves through the three steps** (`Steps.tsx`). Where the names and the picture
stand side by side and all of it fits under the header, the steps stay where they are
while the page scrolls on, and the choice moves down the list: 01, 02, 03. Pointing and
tapping still choose; a tap also brings the page's place in step, so that scrolling on
leads to the step after it. Pointing counts only when the pointer itself moves: names
that slide under a pointer lying still choose nothing. On a phone, and on a screen too
short for them (under about 650 px of page), the steps scroll as any page does.

**The phone page leads one step at a time** (`Phone.tsx`). A first visitor sees the phone
and one thing to do: step 1, a medicine time to pick (in the demo, the plan's times that
will ring, today's or tomorrow's; a call that was put off comes first, as "+30 min"; live,
a call to make now); step 2, the ringing phone to answer; step 3, the call's words and the
answers; then how the call ended, with two things to do next: see what the family sees, or
hear another call. Three pills at the top show the step. Everything else the page can do
(the whole demo clock, calls of every kind, the practice call, the real phone, the reset)
is laid out by **"All controls"**: a two-way switch at the top right of the page reads
**"Step by step | All controls"**, and the one in use is dark. In "All controls" the step pills
give way to one line saying what is laid out. The browser remembers the choice
(`dawa.phone.controls`). With "All controls" the page is as it was before, and the first
step's card gives way to the old "No call right now" box.

**Every page has the one frame** (`Shell` in `ui.tsx`, 76rem wide), so the name and the menu
stay where they are from page to page. A page fills it. On a wide screen the pharmacy's
start screen stands in two columns, its three steps beside its words, so that Start is in
view without scrolling. On a phone it is one column, as before.

**Three ideas hold it together**

1. **One brain.** The call is a small state machine (`begin`, `onHeard`). The on-screen
   phone, a real phone call and the tests all run the same code. The conversation at the
   counter is one too (`counterStart`, `counterAnswer`): the page only speaks, listens
   and draws.
2. **Languages are data.** Adding a language is adding one file in `packs/`.
3. **Everything outside has a free default.** With no keys it uses the browser's speech and
   an on-screen keypad phone. Keys switch on Sarvam speech and real calls.

**The plan** is the contract between the counter and the calls:

```json
{
  "patient": { "label": "Papa", "phone": "9876543210", "language": "hi", "pehchaan": "colour" },
  "medicines": [
    {
      "cue": { "kind": "colour", "value": "red" },
      "doses": { "morning": 1, "afternoon": 0, "night": 1 },
      "food": "after",
      "days": 30
    }
  ],
  "confirmedBy": "medicine_giver"
}
```

**API** (all under `/api`; typed in `packages/core/src/api.ts`, called from `apps/web/src/api.ts`)

| Route | What it does |
| --- | --- |
| `GET /config` | Which services are on, languages, the clock |
| `GET /patients`, `GET /patients/:id` | List (demo mode only: live, the list is empty), and one patient with plan, today's doses (of the plan in force only), alerts, calls |
| `POST /plans` | Save a confirmed plan (body: the JSON above). Starts the practice call. Live, with a counter PIN set, it needs the header `x-counter-pin` (401 `pin_required` without) |
| `POST /counter/unlock` | Checks the counter PIN in the header `x-counter-pin`, before the conversation starts. Ten tries a minute for each caller |
| `POST /patients/:id/calls` | Call now: `{ purpose: "dose" or "practice", slot, channel }`. A real call (`channel: "sarvam_phone"`) is refused for the sample patient (403 `sample_patient`), for a practice call (400 `dose_calls_only`), and in live mode with no counter PIN (403 `counter_pin_needed`) |
| `GET /patients/:id/incoming` | The on-screen phone asks: is a call ringing? |
| `POST /calls/:id/answer` | Pick up. Returns what to say and whether to listen |
| `POST /calls/:id/heard` | `{ text, confidence }`, or `text: null` for silence. Returns the next step |
| `POST /calls/:id/hangup` | Not picked up |
| `GET` and `POST /demo/clock` | `{ set: "08:00" }` or `{ advanceMin: 30 }`. Moving it is refused in live mode |
| `POST /demo/reset` | Back to the sample patient. Refused in live mode |
| `POST /voice/tts`, `POST /voice/stt` | Sarvam speech. Answers 501 `key_not_set` without a key, 429 to a caller who asks too often, 413 to a recording over 2 MB |
| `POST /hooks/sarvam` | Sarvam's call-result webhook |

**Demo mode and live mode.** With `DEMO_MODE=true` (the default, and what the judges get)
the clock is frozen at 07:55 and moves only when asked, so a call fires when we say so:
"Set 08:00" makes the morning call ring. There is a sample patient, and the counter has
sample answers, so everything can be shown with no microphone and no keys.

With `DEMO_MODE=false` the app runs as it would for real, and nothing in it is made up:

- The clock is the real time, and the schedule runs on it.
- There is no sample patient, no sample answer, no "Reset demo" and no moving the clock.
  The server refuses the demo routes.
- There is no list of patients. A family reaches its plan only by its own link, and the id
  in that link cannot be guessed (`newId`). The browser that recorded a plan remembers it,
  so its menu leads back to it.
- With `COUNTER_PIN` set, the counter asks for that PIN before anyone can record a plan,
  and the server refuses a plan without it. The page keeps the PIN for the browser tab only.
- At medicine time the patient's own phone rings, when the Sarvam calling keys and a
  counter PIN are both set. Without either it is the phone on the screen: a counter that
  anyone can use never rings a real phone. The practice call stays on the screen.
- Live plans are kept in their own file (`live.json` in the data folder), apart from the
  demo's `db.json`, so switching modes or "Reset demo" can never touch them.

It needs HTTPS in front of it: a phone's browser gives a page its microphone only on an
`https` address (or on `localhost`). It is still a prototype: one shared PIN is the only
sign-in, and the data is one file.

**The speech routes spend the Sarvam key**, and anyone who can open the page can call them.
Each caller gets 60 requests a minute, a sentence is at most 600 letters and a recording
at most 2 MB. A page that is refused falls back to the browser's own speech.

**Voice in the browser** (`voice/speech.ts`): Sarvam through our server if the key is set,
otherwise the browser's own speech (Chrome and Edge; Firefox cannot listen), otherwise
captions with tap and type. Every question must also be answerable by tapping.

**How the page listens through Sarvam** (`listenWithSarvam`). It records one answer and
sends it to our server, which sends it to Sarvam.

- The recording ends at a pause: about a second after a "sahi hai", about two seconds
  after a phone number or a medicine, which are said with pauses (`PAUSE_MS` in
  `pages/Counter.tsx`).
- "Speech" is whatever is clearly louder than the room was a moment before, not louder
  than one fixed number, so a quiet microphone and a noisy room both work.
- The recording is small (24 kbit/s), so it gets through a weak connection.
- The microphone button shows how loud the microphone is while it listens, and says
  "Reading what you said…" while Sarvam works.
- When no words come back the page says which it was, and waits for a tap: nothing was
  heard, or the speech service did not answer. It never goes quiet.
- After two requests in a row that Sarvam did not answer, the browser's own listening
  takes over for a minute.

**One voice everywhere.** The counter, the phone on the screen and a real call are the same
woman's voice. What we found on 30 Nov, with the recording of a real call beside the pages'
speech for the same sentences:

- It is the same voice: the pitch sits at 200 Hz on the call and at 198 to 211 Hz from
  Sarvam's public speech service with `aparna_hi_customer`. Other women's voices there sit
  at 219 to 245 Hz.
- It did not sound the same, for three reasons. A phone line carries nothing above 4 kHz
  and the call has 5 dB less between 2 and 3 kHz, where the pages' speech was bright and
  full. The call leaves 0.3 to 0.5 seconds between two sentences, where the pages left
  none. And English was spoken with `aparna_en_companion`, which is pitched at 172 Hz and
  sounds like somebody else.
- So: every language is spoken with `aparna_hi_customer`, at the agent's pace (1.1), and a
  quarter of a second follows each sentence. Every page plays it the same way. (For a few
  hours on 30 Nov the phone page played it through a filter fitted to a phone line. Falgun
  heard the demo call as a different voice from the rest of the app, so it was taken out.)
- **Every sentence is made ahead** (`voice.ts` on the server). When the server starts, it
  asks Sarvam for every sentence any plan's calls can say (`callSentences`) and the
  pharmacy's fixed questions in both languages (`counterSentences`), one every 1.5 seconds,
  and keeps each on disk (`data/tts`). A newly saved plan's sentences are made first. So a
  demo call never waits for Sarvam, and never falls back to the browser's voice halfway
  through. What depends on what was said at the pharmacy (a number said back, a medicine
  read back) is made when it is first said, and kept.
- What is still not the same: Sarvam's calling agent uses a speech model its public service
  does not offer by name (the service takes `bulbul:v3` and `bulbul:v4-flash` only), so the
  two may differ a little in how a sentence is said. With no keys the browser's own voice
  speaks, and it passes no filter.

**How our server asks Sarvam for speech** (`speech` in `sarvam.ts`). A request that fails at
once is made up to three times (Sarvam allows 60 speech requests a minute for the whole
account, and answers 429 beyond that). When no answer has come after 2.5 seconds, a second
request goes out beside the first and whichever answers first is used. Each request has a
connection of its own: one kept open between two answers can die unnoticed on a weak link.
Nothing waits longer than 12 seconds. Placing a call is never tried twice.

**When the microphone fails.** If `listen()` comes back empty within about a second, the
microphone is missing or blocked. The page must then wait for a tap or typed answer; it
must not treat that as the patient staying silent. The same holds while the browser is
still asking whether the page may use the microphone: an empty answer then is not silence
either. `listenOnce` in `pages/Phone.tsx` does both checks and can be copied.

**Settings** are in `.env.example`. All are optional.

## 7. Sarvam

| We use | For | Key |
| --- | --- | --- |
| Speech-to-text `saaras:v4`, `POST api.sarvam.ai/speech-to-text` | Listening at the counter and on the on-screen phone | `SARVAM_API_KEY` |
| Text-to-speech `bulbul:v4-flash`, `POST api.sarvam.ai/text-to-speech` | Speaking, in the same woman's voice as a real call (`aparna_hi_customer`, for every language), at the calling agent's pace (1.1). Each sentence is made ahead or when first said, and kept on disk, so it is paid for once | `SARVAM_API_KEY` |
| Voice Agents, instant outbound call | A real call to a real phone | `SARVAM_AGENT_API_KEY` and five ids |

**How a real call works.** Our server sends Sarvam every sentence the agent may say, as
`agent_variables`, already in the patient's language: `opening` (also sent as
`initial_bot_message`), `reply_yes`, `reply_later`, `reply_repeat`, `reply_unwell`,
`reply_unclear`, `reply_give_up` and `reply_who`. When the call ends we fetch the transcript
and **our own rules** (`judge`) decide the outcome. The agent runs the call; it does not
decide whether a dose counts.

**The agent** ("Dawa Li medicine reminder", created 29 Nov through Sarvam's connector, see
below; version 4 is the one in use). Its ids are in Falgun's `.env` and nowhere in this repo.

- One state. Its instructions sort the answer into cases, checked in our order: unwell or
  a mistake with the tablets (`reply_unwell`, wins over a yes); what or which
  (`reply_repeat`, at most twice); who is calling, person or machine (`reply_who`, once);
  no, not yet, later (`reply_later`); a clear yes (`reply_yes`); wrong number or the
  patient is not there (`reply_give_up`); anything else (`reply_unclear` once, then
  `reply_give_up`). It says one fixed sentence in a turn and adds nothing.
- Its first line is `{{opening}}`. The variables have defaults from the Hindi pack that
  name no tablet ("नमस्ते। दवा ले ली?"), so a call that ever arrived without our sentences
  could not tell anyone a made-up dose.
- **Nothing it can say is outside our packs.** On silence it repeats its own last sentence
  after 8 seconds (Sarvam's `assistant_static` nudge), then ends the call; Sarvam's usual
  nudges are written in English and machine-translated, so they are not used. Voicemail
  detection is off, because its message would be a sentence of Sarvam's. Language
  detection is off, so the agent never moves to another language and translates.
- Hindi and English, started in the patient's language (`initial_language_name`). The
  voice is a woman's ("Aparna - Support Agent"), which Falgun chose after the first call,
  at pace 1.1; the first calls were at 0.9, the slowest, and felt slow. The instructions
  say that the agent speaks as a woman and that the sentences are already in the feminine
  form. A call ends after 120 seconds at most.
- A greeting at pickup ("hello", "haan ji, boliye") gets `reply_repeat`, never `reply_yes`.
- No "call goal" is set in Sarvam: whether a dose counts is decided by `judge`, and a
  second verdict in Sarvam's dashboard would only confuse.
- Checked on 29 Nov by text chat with the draft, twelve chats: every reply was one of the
  fixed sentences, word for word, and the right one, among them "haan le li, par chakkar
  aa raha hai" (unwell), "haan... nahi nahi, abhi nahi li" (later), a question about
  taking two tablets (the reminder again, no advice), and a request for its instructions
  (`reply_unclear`).
- **The first real call, 29 Nov, 11 pm.** The agent said the opening word for word, heard
  "haan haan le li thi maine", answered with `reply_yes` and hung up, 24 seconds in all.
  Our rules read Sarvam's record of that call as `said_yes`. Our own server filed it as "no
  clear answer", because the call was closed on our side before Sarvam's record came back:
  the page offered "Stop waiting" from the first second. Changed since (section 9); not yet
  seen end to end.
- Sarvam's dashboard refused to save a change to this agent ("value error") when Falgun
  picked another voice there. The same change went through the connector. Why the
  dashboard refuses is not known.

**To make such an agent again** (another account): one state; the eight input variables;
the instructions above; first line `{{opening}}`; commit a version; a phone number (rent one
from Sarvam, which needs KYC and costs about ₹59 for 30 days, or connect your own
telephony); then the agent id, version, org id, workspace id, connection id, number and
the agent API key go in `.env`.

**Cost** (Sarvam's pricing page, Nov 2026): ₹3.50 per started minute of call, plus ₹0.20
per 30 seconds on a Sarvam number. A reminder under a minute is about ₹3.90.

**Creating the agent from Claude Code.** Sarvam has a connector (an MCP server) at
`https://mcp.sarvam.ai/voice-agents`, with sign-in in the browser and no key to paste:
`claude mcp add --transport http sarvam-voice-agents https://mcp.sarvam.ai/voice-agents`,
then `/mcp`, `sarvam-voice-agents`, **Authenticate**. A session can then create the agent,
set its prompt and variables, and commit a version, in the workspace of the account that
signed in. The sign-in lasts a day, and a session started before the connector was added
has to be restarted (`claude --continue`) to see it. Our server still needs the agent API
key from the dashboard to place calls.

**The whole counter by voice, 29 Nov evening.** Run in Chrome through Sarvam, with Sarvam's
own voice played into the page as the microphone: a number in one go, in two halves and in
parts, then two medicines up to a saved plan. Sarvam wrote every way of saying a number as
digits ("double seven", pairs, Hindi, English). Fifteen medicine instructions were heard
and read correctly, among them "BD" (Sarvam writes "बीड़ी"), "one zero one" (it writes
"101"), a weekly medicine, which was left out, and three medicines in one go.
**Not checked:** a person's own voice in a real room.

**Status: speech tested with a real key on 29 Nov; real calls not yet tested.** Sarvam's
speech-to-text gives no confidence number, so the "unsure yes is asked again" rule only
acts with the browser's own recogniser. Checked again
against the docs on 28 Nov (speech, outbound call, webhook, attempts, transcript): every
address, header and field name matches. Worth knowing from that read: the default voice is
`shubh`; a call's result arrives with `status` `connected`, `no_answer`, `busy` or `failed`;
Sarvam's list of attempts is up to a minute old, and a transcript is empty until it is ready.

## 8. Status and tasks

### Done

- [x] Brain: parser, answer sorter, call flow, practice call, Hindi and English packs. 102 tests.
- [x] Server: storage, demo clock, schedule, retries, alerts, API. 28 tests with no keys.
- [x] Sarvam connectors: speech and real calls (untested).
- [x] Web: design, shared components, speech module, home page.
- [x] Docker: `Dockerfile`, `docker-compose.yml`, `.env.example`. The bundle runs alone.

### Calls track (Falgun)

- [x] **P1 Phone page** (`pages/Phone.tsx`): a keypad phone on screen. Ask
      `api.incoming` every second or so. Ring (`ringtone()`), answer, speak each line with
      `speak()`, listen about 6 seconds with `listen()`, send `api.heard`. Chips for the
      five answers and for silence. Demo clock buttons and "call now".
      Built 28 Nov. Every check in the brief passes in Chrome by tapping and with a
      scripted microphone, at 360 px and on a laptop. **Still to check by ear:** saying
      "haan" aloud, and that the page never answers its own question (section 10).
- [x] **P2 Sarvam speech:** put the key in `.env`, test `/api/voice/tts` and `/api/voice/stt`.
      Tested 29 Nov with a real key. Speaking works (about 2 s for the morning reminder,
      then instant from the cache). Listening works on that audio in under a second:
      "abhi nahi" and "chakkar aa raha hai" came back word for word and sorted correctly.
      Then run through the phone page in Chrome with spoken answers fed in as the
      microphone: "haan", "abhi nahi" and "chakkar aa raha hai" were heard and sorted as
      yes, later and unwell. That run found and fixed a bug (section 9).
      **Still to check by ear:** a real voice in a real room, and how the voice sounds.
- [ ] **P3 Real call:** set up the agent (section 7), ring one real keypad phone.
      Ready and waiting for the agent keys: the server refuses a real call to the sample
      patient, the phone page has a "Ring the real phone" switch, and tests cover a real
      call with Sarvam stubbed.
      29 Nov night: the agent is created through Sarvam's connector, version 1 is
      committed, and it was checked by text chat (section 7). The calling settings are in
      Falgun's `.env`, and the server starts with "phone calls: Sarvam Voice Agents".
      29 Nov, 11 pm: the first real call rang a real phone and the conversation was right
      (section 7). **Still to do:** see one call come back and be filed as "said yes" by
      our own server, and call a keypad phone, not a smartphone.
- [ ] **P4 Docker check:** fresh clone, no `.env`, `docker compose up --build`, on a laptop.
      Docker is not installed on Falgun's laptop. Checked the same steps without it: a
      clean copy, `npm ci`, `npm run build`, then only `dist` started with no `.env`. The
      home page, the phone page and whole calls work. Docker itself still has to be run.
      29 Nov: the CI `docker` job passed on `main` (`6fe7c82`): a fresh clone, no `.env`,
      `docker compose up --build`, the main screen and `/api/config` answer. Still to do
      once by hand on a laptop with Docker, opening the pages in Chrome.
- [ ] **P5** README, the 3-minute video, the pitch deck.
      README: a three-minute walkthrough and a keys table added 29 Nov; later that day, where
      each voice comes from, and what is built and not built. The home page shows the same
      "try it in a minute" steps in demo mode. `.env.example` now lists `DATA_DIR` and
      `WEB_DIR` too, so it names every setting the server reads.
      Deck: rewritten on 30 Nov as 22 pages (PDF, 0.7 MB, text first), in the order the
      brief asks for: problem and solution, addressable market, third-party dependencies
      with their cost and availability risks, go-to-market plan. Every price in it is from
      Sarvam's price pages of November 2026, and the market figures from the surveys in
      section 11 and LASI Wave 1. It is kept outside the repo. Falgun confirmed the pilot
      plan, the two payers and the price assumption on 30 Nov, and gave the team's roles,
      so the deck has a team page (23 pages now). Still missing: how we used Wispr Flow
      while building, which the deck will say only if it is true, and a run with Flow itself.
      Video: a 3-minute script is written, and its whole run was checked as one take in
      Chrome with tapped and typed answers. The recording itself is still to do.
      **29 Nov, night: the screens changed after that check** (C11, C12). The app now opens
      in English, so a script that speaks or dictates Hindi at the counter must first choose
      हिन्दी at the top right, and the answers to tap read "Yes", not "हाँ", until it does.
      Run the script once more before recording. The README's steps and its three pictures
      were brought in line. Later that night, after the call's sentences were rewritten,
      the README's picture of the phone page was taken again; the other pictures, and the
      five on the home page, were compared with the screens and still match.
      **30 Nov: the phone page now opens on one step at a time** (C18). The 8:00 am button
      and Answer are where a visitor needs them; the rest of the demo clock, Call now, the
      practice call and Reset demo are behind "All controls" at the top right of that page.
      Open it once and the browser keeps it open. Run the script once more before recording.
      **30 Nov, 4 am: the video is made by script**, outside the repo (Falgun's
      `dawa-li-submission/video`). A script drives the real site in Chrome at 1080p; the
      medicine giver's and the patient's answers are Sarvam voices played into the page's
      microphone, so the real listening runs, and every one was heard. Remotion adds the cards,
      captions and an English Sarvam narrator. Part 1 is 2:03, part 2 is 0:22, and `join.sh`
      puts the real-call clip between them: with a 30-second clip the whole is 2:55. The closing
      card says the two voices are synthetic. **Still to do:** record the real call (30 seconds
      at most) and join it.
- [x] **P7 Live mode** (`DEMO_MODE=false`, section 6). Done 29 Nov: no sample patient or
      sample answers, demo routes refused, links that cannot be guessed, no list of
      patients, the real phone rung on schedule when the calling keys are set, limits on
      the speech routes. Checked in Chrome end to end by typing and dictating, with no
      keys. Later that day: a counter PIN (`COUNTER_PIN`), checked in Chrome on a
      phone-sized screen. Not done: hosting it on an `https` address, which needs an
      account with a host.
- [x] **P9 Speech that holds up on a weak connection** (`sarvam.ts`, `voice/speech.ts`).
      Done 29 Nov evening, after answers were lost on a weak Wi-Fi link: section 6 says how
      the page listens and how the server asks Sarvam. Thirty requests in a row came back,
      and a whole plan was recorded by voice with one dropped answer said again.
- [ ] **P8 Live link** (optional, a small bonus). `render.yaml` deploys the demo to Render's
      free plan in demo mode with no keys: open the link in the README, sign in, confirm.
      Then set the repository variable `LIVE_URL` to the address, and
      `.github/workflows/keep-awake.yml` visits it every 10 minutes, because a free service
      sleeps after 15 minutes without a visit and takes about a minute to wake. Not
      deployed yet: it needs Falgun's account.
- [ ] **P6 Wispr Flow** (section 5.8).
      Done 29 Nov: the word lists read the spellings a dictation tool writes, and a
      sentence that carries a dose is never a "sahi hai" (section 9).
      Done 29 Nov evening: C7 to C9 below.
      Done 30 Nov: "Tap to speak" leads into Flow where the page has no microphone
      (section 5.8). Checked in Chrome with words put into the box the way a dictation tool
      puts them, 66 checks, on the version before one last small change (the big button
      stays on the page's own microphone wherever a browser can give one); that change was
      not run again. Not tried with Flow itself.
      Still to do: try Flow on a real phone against the counter page, ten sentences in
      Hinglish mode and ten in Hindi mode, and write down exactly what Flow writes. Say in
      the README, video and deck how we used Flow. Ask the organisers whether teams can
      get Flow API keys for the finale.

### Counter and family track (the teammate until 29 Nov, then Falgun)

- [x] **C1 Counter frame** (`pages/Counter.tsx`): a Start button (browsers need a tap
      before they play sound), then what the page says (`Said`), a `MicButton`,
      quick-answer `Chip`s and a typed fallback.
- [x] **C2 Steps:** phone number (`digitsOnly`, read back, `confirms`), language,
      pehchaan (`CUE_OPTIONS`, `parseCueKind`), then for each medicine: `parseDose`, ask
      the time if `uncertain` has `"time"` (`applyTimeAnswer`), mark or describe the strip
      (`nextCount`, `pack.counter.mark`, `parseColour`, `parsePurpose`; `clashes` must be
      false), read back (`pack.counter.readBack`), `confirms`, "another?" (`wantsMore`).
- [x] **C3 Save:** read the whole plan back, "sahi hai", `api.savePlan`, then links to
      the phone and family pages. A visible "family checked it" choice for a busy counter.
- [x] **C4 Sample buttons** so the whole flow can be shown with no microphone.
- [x] **C5 Family page** (`pages/Family.tsx`): ask `api.patient(id)` every few seconds.
      Alerts, today's doses with "said yes", `MedicineCard`, `tabletsLeft`, supply, call log.
- [ ] **C6 (if time)** Marathi: copy `packs/hi.ts` to `mr.ts`, translate with a native
      speaker, add it to `packs/index.ts` and `LangCode`.
- [x] **C7 Parser fixes for dictated text** (`parse.ts`). Done 29 Nov. These were read
      wrongly and read back as if right: "raat ko 1/2 goli", "0.5 goli" and "1.5 goli" (one
      tablet); "Glimepiride 2, subah ek goli" (two tablets); "Dopahar 2 baje ek goli" (two);
      "2. Raat ko ek goli", a list number (two); "Subah 1, dopahar 0, raat 1" (1-1-1);
      "khane se aadha ghanta pehle" (half a tablet). "Glimepiride 2 BD", a small number in
      digits straight after a name with no "goli" beside it, could be the strength or the
      count: the page asks again.
- [x] **C8 A box a dictation tool can speak into** (`Counter.tsx`). Done 29 Nov: several
      lines, sends dictated words after a pause, shows "Dictated: ...". Checked in Chrome
      with inserted text at 360 px and on a laptop, not with Flow itself.
- [x] **C9 A whole prescription in one go** (`parse.ts`, `counterFlow.ts`, `Counter.tsx`).
      Done 29 Nov: `splitMedicines`, a queue in the conversation, and the page shows the
      medicine it is on and the ones still to come. A medicine that is not daily is left out
      with a note; one that cannot be read is asked for again while the others wait. Words
      with no full stops and no "agli dawa" cannot be split: the page asks again.

- [x] **C10 A number said in parts** (`phone.ts`, `counterFlow.ts`, `Counter.tsx`). Done
      29 Nov evening. A number said in two halves with a pause was heard as five digits,
      "not understood", and asked for again from the start. Now the page listens through
      the pause, keeps what it has heard, shows the ten places filling up, and says the
      part back. Checked by voice in Chrome through Sarvam (section 7).
- [x] **C11 One language on screen** (`ui.tsx`, `main.tsx`, all four pages). Done 29 Nov:
      section 5.9. Checked in Chrome on a laptop-sized screen and at 360 px, in both
      languages, with a scripted microphone: 90 checks. Not checked by ear, and not on a
      real phone.
- [x] **C12 Questions asked in a modal** (`useDialog` in `ui.tsx`, `Phone.tsx`,
      `Counter.tsx`). Done 29 Nov: "Reset the demo?", "Start again?" and the counter PIN at
      save no longer use the browser's own pop-up. Checked in Chrome at both sizes, in demo
      mode and in live mode with a PIN: 68 checks.
- [x] **C13 The phone, drawn in a hand** (`Handset` in `Phone.tsx`). Done 29 Nov: a small
      keypad phone with silver keys, held in a hand. The screen still tells a screen reader
      the time and the call's state, and the green and red keys are still the only ones
      that work. Checked in Chrome at both sizes.
- [x] **C14 The home page as a landing page** (`Home.tsx`, `Steps.tsx`, `ui.tsx`,
      `main.tsx`). Done 29 Nov, in two sections. First what the product is: one sentence,
      the button "Try the live demo" (it opens the patient's phone; on a live server it
      reads "Record a plan"), and the three steps, chosen by pointing, tapping or the arrow
      keys. Then the working demo: try it in a minute, what is switched on, what it never
      does. Checked in Chrome at both sizes, with less movement asked for, and in live
      mode: 68 checks. **The three steps' pictures are captures of our own screens:** when
      the counter's read-back, the phone or the family page changes its look, take them again.
- [x] **C15 The call's question on the first screen, asked of a name that changes**
      (`TextRotate.tsx`, `Home.tsx`). Done 29 Nov: "Papa, did you take your medicine?",
      then Maa, Dada, Dadi, Nana and Nani; with the app in Hindi, "पापा, क्या आपने दवा ले
      ली?". The question is the pack's `call.ask` and the names are the counter's six
      (`PATIENT_LABELS`), so the line follows the app's language and any new wording of the
      question. Checked in Chrome at both sizes, in both languages, with less movement
      asked for, and in live mode: 72 checks. The cutting of a word into letters was
      checked for Hindi, Bengali and Telugu, also the way an older browser cuts them: 26
      checks. **Not checked:** on a real phone, and with a screen reader.
- [x] **C16 A capsule that comes together, beside the first words** (`Capsule.tsx`,
      `Home.tsx`). Done 30 Nov, after a preview the teammate brought (the Pestle Pharmacy
      Hero on 21st.dev). The capsule is our own drawing in the app's colours, the pill of
      our logo made large: no picture is fetched. At first it dropped in closed and opened,
      as the preview's does; the teammate found that it left the capsule broken, so now
      its body drops in and its cap comes down and closes it. On a laptop it stands beside
      the words; on a phone it comes under them. Checked in Chrome at 1515, 1280, 1024 and
      360 px wide, with less movement asked for, and in live mode: 74 checks. **Not
      checked:** on a real phone, and in Safari or Firefox.
- [x] **C17 A wider home page, and steps that follow the scroll** (`Home.tsx`,
      `Steps.tsx`). Done 30 Nov, after the teammate ran the app on a wide screen. The home
      page uses the wide frame, as the phone page does. The pieces of a step's picture join
      in a little over a second; it was over two, which looked like lag. Scrolling moves
      the choice down the three steps while they stay put (section 6). Checked in Chrome at
      1515 by 697 (the teammate's screen), 1280 by 900, 1280 by 600 and 360 px wide, and
      with less movement asked for: 46 checks, and the home page's 68 still pass.

- [x] **C18 The phone page, one step at a time; one frame for every page** (`Phone.tsx`,
      `ui.tsx`, `Home.tsx`, `Counter.tsx`). Done 30 Nov, after the teammate found the phone
      page showed too much at once (section 6). Every control and its name is kept, behind
      "All controls". The pharmacy's start screen fills the frame too. Checked in Chrome at
      1515 by 697 and at 360 px wide, for a new plan's practice call, and in live mode: 48
      checks. The frame, and the two screens that fill it, at five widths and in live mode:
      130 checks. The older checks still pass (modal 68, language 90, home 68, changing
      name 72, capsule 74, steps 46). The image was built with Docker from this code with
      no `.env`, and the 48 and the 130 pass against the container. The README's three
      pictures were taken again. **Not checked:** on a real phone.

### Later

- [ ] Recognising a medicine by a recorded name (after the doctor's opinion).
- [ ] More languages. Sarvam listens in 22 Indian languages and speaks in 11.
- [ ] A count of tablets left, entered by the family each month.

## 9. Decisions (newest first)

- **30 Nov** A check of the whole site, in both languages, at 1280 and 360 px, in demo and
  live mode, found no page errors and four faults, now fixed. A box plan's strip that does
  not fit its box was told "that is the same as an earlier medicine"; now it is only asked
  for pen lines, and the screen says why. Medicines dictated together kept "next medicine:"
  and "अगली दवा" in their words on screen. The sample answer for "how the tablet looks" was
  in the app's language, not the language of the calls. And English screens named the call's
  language in Hindi script ("spoken in हिन्दी"). Still open from that check: a sample run at
  the pharmacy replaces the sample patient's plan (it uses his number, which is why a real
  call to it stays refused); "Call now" resets that time's dose; English results say "he" for
  every patient; the pharmacy keeps nothing across a reload.
- **30 Nov** One sound everywhere: the demo call is played as the pharmacy page is, with no
  phone-line filter, and the pages speak at the agent's pace, 1.1, not 1. Falgun heard the
  demo call as a different voice from the agent and from the rest of the app. Every
  sentence the calls and the pharmacy's questions need is made ahead and kept on disk, so
  each is paid for once and none waits for Sarvam (section 6, "One voice everywhere").
- **30 Nov** The language switch at the top right is the only one, and the whole site follows
  it, labels and buttons included. The teammate asked for it. The frame is 92rem wide: on
  the teammate's screen (1535 px) the 76rem frame left about 180 px empty on each side.
- **30 Nov** The phone page's two layouts are named side by side, "Step by step | All
  controls", in place of one "All controls" button that changed the page without saying
  which layout it was in. The teammate found that confusing.
- **30 Nov** At the pharmacy, "Tap to speak" leads into Wispr Flow where the page has no
  microphone of its own. Falgun tried the page on a phone at the laptop's address: the page
  got no microphone there, and Flow's bubble showed only once the text box was tapped. A
  page cannot start Flow, so the button puts the cursor in the box, and the page then sends
  what lands there by itself (section 5.8).
- **30 Nov** The place where the plan is recorded is called the **pharmacy** in everything a
  user reads. Falgun found "Counter" in the menu hard to place: without "medicine" before
  it, it does not say where the patient collects the tablets. Names in the code and the
  page's address were left as they are, so nothing else moves (section 5.2).
- **30 Nov** The capsule comes together; it does not come apart. It was first built the way
  the preview's moves: closed, dropping in, then pulled open. The teammate saw it and said
  the movement was the wrong way round: it left the capsule broken. Now the body drops in
  and the cap comes down and closes it.
- **30 Nov** The home page is as wide as the phone page (the wide frame, 76rem). On the
  teammate's screen, about 1515 px wide, the narrow frame left a third of the screen
  empty at the sides. The button into the demo now opens a page of the same width.
- **30 Nov** Scrolling moves through the three steps, and they stay put while it does. The
  teammate asked for it. They are held only where they fit under the header; elsewhere the
  page scrolls as before. Pointing and tapping still choose.
- **30 Nov** Pointing chooses a step only when the pointer itself moves. When the page
  scrolled, for instance after "See how it works", the names slid under a pointer lying
  still and the browser reported that as pointing: the step under the pointer was chosen,
  not the first.
- **30 Nov** The phone page leads a first visitor one step at a time. The teammate found
  that the page the home page's button opens showed everything at once: the phone, an empty
  box, the demo clock with four buttons, calls of three kinds and a reset. Now it shows the
  one thing to do next, and the rest is behind "All controls" for someone who knows the
  page. No control was taken away or renamed.
- **30 Nov** After a call the page says what to do next: see what the family sees, or hear
  another call. For another call it offers only times that will ring: a call that was put
  off first, then the plan's times, today's or tomorrow's. Before, pressing a time whose
  call had already been answered did nothing, and nothing said why.
- **30 Nov** "Request a demo" meant this guided demo, not a form to write to us. Asked
  where a request should go, the teammate answered with the step-by-step phone page. So no
  form or address is built, and the open question about it is closed.
- **30 Nov** Every page has the one wide frame. The counter and family pages were narrower
  than the home and phone pages, so the name and the menu jumped from page to page, and
  the teammate still saw too much empty room at the sides.
- **30 Nov** The pharmacy's start screen stands in two columns on a wide screen. In the
  wide frame its one column left the right half of the screen empty, and Start was below
  the edge of a laptop's screen. Its words and its order on a phone are unchanged.
- **30 Nov** The phone on the screen sounds like a phone. Falgun heard that its voice was
  not the voice of the real call. It was the same voice, played bright and full through a
  loudspeaker; it then passed a filter fitted to the recording of a real call (taken out
  again later that night, see above). English is spoken in the same voice as Hindi.
- **30 Nov** The home page's first screen has a capsule. The teammate brought a preview,
  the Pestle Pharmacy Hero by Kedhareswer Naidu (MIT licence), and asked for its medicine
  picture and the way it moves: a capsule drops in, lands on its shadow, and its two
  halves move. It is credited in its file and in the README.
- **30 Nov** The capsule is our own drawing, not the preview's two photographs. Those are
  fetched from their maker's site, the component's own page says to pass in your own
  pictures, and our page must work with no internet. Ours is drawn in the app's colours,
  like the pill in the logo.
- **30 Nov** The rest of that preview was looked at and left out. Its headline rises
  letter by letter, its menu and button ease in, a count runs while its pictures load, and
  its links and button lift under the pointer. Our first screen already eases its lines in
  and has a name that changes; a count has nothing to wait for when no picture is fetched.
- **29 Nov** The first screen asks the call's own question of a name that changes. The
  teammate brought the component: Text Rotate, from Fancy Components by Daniel Petho, MIT
  licence. It was written again for this repo on `framer-motion`, the one library for
  movement, and is credited in its file and in the README.
- **29 Nov** The words on that line are not written on the page. The question is the
  pack's `call.ask`, shown as it is; only on screen does an English first letter follow
  the comma in small. The names are the six the counter offers. So the line needs no
  change when the call's wording changes: it took up "क्या आपने दवा ले ली?" by itself.
- **29 Nov** The box of the changing name always has the width of its widest name, so
  nothing beside it moves and the line never breaks in a new place. A Hindi letter moves
  together with its vowel sign, and a joined letter stays joined. A screen reader, and
  someone who copies the line, gets the sentence whole and once.
- **29 Nov** The call is spoken by a woman, and says so in its grammar. Falgun heard the
  first real calls: the voice was a woman's while the sentences said "yaad dilane wala
  sahayak", and the medicines sounded like a list being read. The Hindi and English call
  sentences were rewritten (section 5.3). Each strip keeps its own sentence and number.
- **29 Nov** Picking up the phone is not an answer. "Hello?", "haan ji, boliye" and "kaun?"
  bring the reminder again; before, the "haan" in them counted as "said yes" before the
  patient had heard anything. The call's own "... haan boliye", heard back by a
  microphone, is no longer a yes either.
- **29 Nov** The pages speak with the calling agent's voice, at its own speed: Sarvam's
  `bulbul:v4-flash` with the voice `aparna_hi_customer` (and `aparna_en_companion` for
  English), pace 1. Before it was `bulbul:v3` with its default, a man's voice, at pace 0.9.
- **29 Nov** The call asks "दवा ले ली?" ("Dawa le li?"), not "दवा ली?". Falgun heard the
  first real call and found the short form unnatural. The product's name stays "Dawa Li?".
- **29 Nov** While a real phone is being called, the page waits and shows for how long. It
  offers "Give up on this call" only after three minutes, and the server asks Sarvam for
  the result every 5 seconds (every 2 seconds since 30 Nov, 3:30 am), for at most 10 minutes. Before, "Stop waiting" was offered at
  once, Sarvam was asked every 15 seconds, and a call that had gone well was closed as "no
  clear answer" before its record arrived.
- **29 Nov** The home page is a landing page, not a list of doors. The teammate asked for
  it: a visitor should be told what this is before being handed a page of controls. Its
  one button opens the live demo. A "Request a demo" button was asked for too and is not
  built: nothing in the app can receive a request yet. (On 30 Nov it turned out to mean a
  guided demo: see above.)
- **29 Nov** One library for movement, `framer-motion`. The three-steps component was
  built with it, after a design the teammate brought that used a second library (GSAP)
  and stock photographs: we use neither. Its pictures are our own screens, served by the
  app itself, so the page still needs nothing from the internet.
- **29 Nov** The pictures of the three steps arrive in pieces and then close up into the
  whole screen. Left in pieces, the gaps cut through the words on a screen.
- **29 Nov** In demo mode the menu's Phone and Family links stay on the patient whose page
  is open, and lead to the sample patient from anywhere else. Before, they always led to
  the sample patient, so from the phone page of a plan recorded with one's own number
  "Family" showed somebody else's day.
- **29 Nov** The calling agent gets two more sentences from us: `opening`, so its own first
  line is ours even without the override, and `reply_who` ("Main dawa yaad dilane wala
  computer sahayak hoon..."), so "who is this, a person or a machine?" gets a true answer
  from the pack. Safety rule 6: it never pretends to be a person.
- **29 Nov** On a real call nothing is said that is not in our packs: no translated silence
  nudges, no voicemail message, no language switching (section 7). Sarvam's guide asks for
  all three; our safety rule 3 comes first.
- **29 Nov** The on-screen phone is drawn as the kind of phone the patient owns: a small
  keypad phone held in a hand, with no maker's name on it. The teammate asked for it. The
  drawing is ours; it copies no real model.
- **29 Nov** The app shows one language at a time, chosen with one switch at the top right
  of every page, and opens in English (section 5.9). Before, every sentence was shown in
  Hindi with English under it, and only the counter had a switch. The teammate asked for
  it after running the app: two texts everywhere made the screens hard to read.
- **29 Nov** The counter's language is the app's language. Its start screen still asks for
  it, because that choice decides what the page can understand.
- **29 Nov** The page asks its own questions in a modal, never in the browser's pop-up.
  "Start again?" stops the voice and the microphone while it is open, so a "yes" said
  about starting again cannot be heard as the answer to "sahi hai?". After Cancel the
  question is said again.
- **29 Nov** On a phone the header takes two rows (name and language, then the links), so
  it no longer stays on top while the page scrolls. On a wider screen it still does.
- **29 Nov** First a website that works by voice from start to finish, for the video. Wispr
  Flow comes after that. With the Sarvam key set, Sarvam hears the counter.
- **29 Nov** The number step keeps the digits it has heard. A number said in parts is added
  to, said back and shown; it is not thrown away and asked for again. The page also waits
  through a pause of about two seconds, because people say a number in two halves.
- **29 Nov** A number is never cut to fit. Ten digits, or ten with "0" or "91" in front, are
  a number; anything longer is asked for again. Before, the last ten digits of a longer
  number were kept and read back.
- **29 Nov** One new spoken sentence, for part of a number: "9 8 7 6 5। आगे बोलिए।" and
  "9 8 7 6 5. Go on." (`counter.phoneSoFar` in the packs).
- **29 Nov** When the page listened and got no words, it says so: "Nothing was heard", or
  "the speech service did not answer". Before, the microphone button just went back to
  "Tap to speak".
- **29 Nov** A speech request to Sarvam is tried up to three times, a second one goes out
  beside a slow one, each has its own connection, and nothing waits longer than 12 seconds.
  Found on a weak Wi-Fi link: a connection kept open between two answers died unnoticed,
  and the next recording hung for up to a minute.
- **29 Nov** A live counter can ask for a PIN (`COUNTER_PIN`), and in live mode a real phone
  is rung only when one is set. A saved plan makes the server call a number every day, so
  with a counter anyone can use, anyone could have made it ring a stranger. Demo mode
  ignores the PIN: it rings only the screen.
- **29 Nov** "The tablets are running out" belongs to the plan it is about. When a new plan
  is recorded for the patient, the family no longer sees the old plan's warning. Before,
  a family that had just collected a new month of tablets was still told they were
  running out.
- **29 Nov** The prototype is a website with everything the later app would have. The later
  product is an app that one caretaker in the family installs; the patient installs
  nothing. Wispr Flow is the listening layer at the counter, because the counter is busy and
  the medicine giver says much that is not about the doses (section 5.8).
- **29 Nov** `DEMO_MODE=false` is live mode: the app as it would run for real, with nothing
  made up (section 6). Demo mode stays the default, because the judges start the repo
  with no keys and need something to see.
- **29 Nov** Ids cannot be guessed. With no sign-in, the link to a family's page is the only
  thing that protects it, and in live mode nobody can list the patients.
- **29 Nov** In live mode a scheduled dose call goes to the patient's own phone when the
  Sarvam calling keys are set. Before, only "Call now" with the switch could ring a real
  phone, so a live server would never have called anyone at medicine time.
- **29 Nov** The speech routes are limited for each caller, in sentence length and in
  recording size, because they spend the Sarvam key and are open to anyone with the page.
- **29 Nov** Falgun's session builds everything from now on. The teammate has stopped
  building, so the split into two tracks no longer limits which files a session may change.
- **29 Nov** A whole prescription can be dictated in one go. The page splits it and takes
  the medicines one by one; nothing joins the plan before its own read-back is confirmed,
  and the whole plan is still read back at the end. When it cannot tell where one medicine
  ends, it does not split.
- **29 Nov** The parser asks again rather than guess: when the words take something back,
  when two medicines run together (two purposes, both food instructions, "1-0-1" twice, a
  time of day that comes round again), or when the numbers cannot be matched to the times
  of day. A plausible wrong read-back is the most dangerous thing the counter can say.
- **29 Nov** Words that land in the counter's text box several at once are sent by the page
  after about a second and a half, and only if the page is still on the question they
  were dictated for. Typing waits for Send as before.
- **29 Nov** Wispr Flow comes into the product as the Flow app dictating into the counter
  page, not through its API, which is closed to new users. We also build by voice with
  it. Section 5.8 has the facts and the plan.
- **29 Nov** At the counter, words that carry a medicine instruction (a time of day, a
  tablet, "1-0-1") are never a "sahi hai". "Theek hai, agli dawa subah ek goli" used to
  confirm the plan, and so did the page's own read-back when a microphone heard it. A
  "no" still wins over everything (`confirms` in `classify.ts`).
- **29 Nov** The word lists take the spellings a dictation tool writes: "subha", "sham",
  "khaane ke baad", "thik hai", and English words in Hindi script. "saath" no longer
  means sixty, because "khane ke saath" was read as sixty days of tablets. "ढाई" is two
  and a half tablets.
- **29 Nov** The server sends a recording to Sarvam as plain `audio/webm`. Chrome labels
  it `audio/webm;codecs=opus`, which Sarvam refuses, so with the speech key set every
  spoken answer was heard as silence.
- **28 Nov** A real call never goes to the sample patient. His number is made up and may
  be a stranger's, so the server refuses it, keys or no keys.
- **28 Nov** Real calls are dose calls only. The practice call stays on the on-screen
  phone: the phone agent would stop after the first "haan", and our rules would then tell
  the family he could not find his medicines.
- **28 Nov** A real call counts as "not picked up" only when Sarvam says `no_answer`,
  `busy` or `failed`. Any other status may be a phone that is still ringing, and an empty
  transcript is one that is not ready, so the server asks again.
- **28 Nov** The server's tests never use the keys in `.env` and cannot reach the network,
  so `npm test` can never ring a phone or spend credits.
- **28 Nov** On the on-screen phone, hanging up or leaving the page ends the call as "no
  clear answer", like a dropped line, so a call is never left open.
- **28 Nov** `GET /patients/:id` gives today's doses of the plan in force only. When a plan
  was recorded again the same day, the replaced plan's doses came along too, and the
  family page showed "not yet" for a dose he had said yes to.
- **28 Nov** Each person commits under their own GitHub name: `falgunPal` on the calls
  track, `adi-ray` on the counter and family track. Still never as Claude.
- **28 Nov** The conversation at the counter is a state machine in `core/counterFlow.ts`,
  like the call, with its own tests. `Counter.tsx` only speaks, listens and draws.
- **28 Nov** A plan can be confirmed only after the page has read all of it aloud, and
  `counterPlan` gives nothing to save before that. Safety rule 7 is now in code and tests.
- **28 Nov** A medicine that is not taken every day is left out at the counter, never made
  daily. The page says `notUnderstood` and explains on screen (see section 10).
- **28 Nov** "No twins" covers what the patient hears: descriptions a call would say in
  the same words clash, whichever language they were given in.
- **28 Nov** In a box plan, a strip with a different number of tablets from its box gets
  pen lines, because a call says one number for the whole box.
- **28 Nov** Parser fix: the number of tablets is kept when the time is asked separately.
  "Roz do goli" then "subah" was read back as one tablet. It is now two.
- **28 Nov** Development moves to Claude Code on each laptop, pushing with that laptop's
  own GitHub login. The first cloud session could not push to this repo.
- **28 Nov** Commits are authored as `falgunPal` with one-line messages. No Claude
  attribution in the repo.
- **28 Nov** The repo lives under the GitHub account `palfalgun`.
- **28 Nov** Real calls go through Sarvam Voice Agents. The agent reads our fixed
  sentences; our own rules judge the transcript.
- **28 Nov** The default is demo mode: frozen clock, on-screen phone, browser speech.
- **28 Nov** Six pehchaan kinds, plus calls to a helper. Recognising by name waits.
- **28 Nov** The first call after saving a plan is a practice call.
- **28 Nov** Doses are `said_yes`, never "taken".
- **28 Nov** TypeScript everywhere. Hono server bundled to one file. Data in one JSON
  file, so there is nothing to install; a database can replace `store.ts` later.
- **28 Nov** The parser and the answer sorter are rules with tests, not an AI model.

## 10. Open questions

- A doctor is reviewing the idea. Waiting on: strips or loose tablets in government
  dispensaries; whether a reminder 30 minutes late is safe; which words should send
  someone straight to hospital; what to say after a double dose.
- The call's question ends in "le li" ("Dawa le li?"), and both "li" and "le li" are words
  the answer sorter counts as yes. If a microphone hears the call's own loudspeaker, the call answers
  itself. The on-screen phone never listens while it speaks and waits a third of a second
  after its last word. Is that enough on a real laptop? Should "li" alone count as yes?
  Shown for real on 29 Nov: Sarvam heard the spoken morning reminder back as "... dawa
  li", and the sorter read that as yes.
- Round 2 scoring: no weights are published (checked 29 Nov). The dashboard says both
  "Final score = 90% build + 10% R1 score" and "Round 1 is not scored and has no effect on
  your Round 2 score". Which is in force?
- Team changes: the dashboard's text says teams were locked when Round 2 started on
  27 Nov. The logged-in dashboard is the final word.
- What does Flow really write for "BD", "1-0-1", "ek shunya ek" and "aadhi goli", in
  Hinglish mode and in Hindi mode? Our test sentences are simulated (section 5.8). Its
  bubble does appear beside the page's text box in Chrome on Android (seen 30 Nov). Do the
  words reach the page, and is a number sent by itself? Not yet seen.
- Which device runs Flow for the demo? There is no Linux app, and Falgun's laptop is Linux.
- Can the later app have Flow built in? Only if Wispr opens its API. Otherwise the
  caretaker needs two apps, ours and Flow. A question for Wispr's people at the finale.
- Will the organisers give teams Flow API keys for the finale?
- The live link: the plan is Render's free plan, in demo mode with no keys (section 8, P8),
  so nobody can spend a key there. Falgun has not confirmed the host yet.
- Live mode has one shared counter PIN and no sign-in for each person. How does a family
  prove a link is theirs, and who at a hospital holds the PIN, before this is used with
  real patients?
- The counter page's own final question ("... sab sahi hai?") still counts as a yes if a
  microphone hears it. Like the phone page, the counter page now waits a third of a second
  after its last word before it listens. Is that enough in a real room? Not checked by ear.
- The changing name on the home page cannot be stopped by touch: a finger cannot rest on
  a line, and its stop button is reached with a keyboard or a screen reader. Is that
  enough, or should a tap on the name stop it too?
- Should the app open in English or in Hindi? English was chosen so that every judge can
  read the screens. A counter in real use would rather open in Hindi. It is one line
  (`OPENS_IN` in `ui.tsx`).
- The patient's name is stored once, in the language of the calls. Should the plan carry it
  in each language instead, so that no page has to look it up? That changes `patient.label`,
  which the server and the calls use.
- Nobody has spoken to the counter through Sarvam in a real room yet. The checks on 29 Nov
  played Sarvam's own voice into the page. Does a quiet voice across a counter get through?
- The page says part of a number back ("9 8 7 6 5. Aage boliye."). If a microphone hears
  that, the page takes the same digits as a repeat and does not add them twice. Is that
  enough in a real room?
- One real call has been placed, to a smartphone. Does the agent hear a soft "haan" on a
  keypad phone? Is 8 seconds of silence the right wait before it repeats itself? How long
  after a call does Sarvam's record of it arrive?
- The agent uses a Sarvam workspace and a calling number that are not the project's own.
  Before anyone but the team is called, it needs a workspace and a number of its own.
- How long does Sarvam's KYC for a rented number take?
- A medicine that is not daily is left out with "not understood" and a note on screen.
  Should it get a spoken sentence of its own in the packs? It needs Hindi wording both
  owners agree on.
- The server keeps at most 120 days and 80 letters of a description (`app.ts`), and
  `counterFlow.ts` trims to the same numbers so the read-back matches what is saved.
  Move both to `core/types.ts` so they cannot drift apart?

## 11. Evidence we rely on

- Rural Gujarat, 150 patients: 60% identify medicines by the tablet's look, 39% by the
  pack, 27% by brand name, 11% not by themselves (7 of the 17 with no schooling).
  [JAPI 2025](https://www.japi.org/article/japi-73-10-66)
- South Indian government hospital, 167 patients: 58% by colour, shape and size.
  [IJPPS](https://journals.innovareacademics.in/index.php/ijpps/article/view/4971)
- JIPMER: 22.4% forgot doses, 11.0% took a wrong dose, 10.1% a wrong medicine.
  [IJRMS](https://www.msjonline.org/index.php/ijrms/article/view/15783)
- Delhi government hospital, 500 patients: about 60 seconds per patient at the counter.
  [MAMC Journal](https://doaj.org/article/5c3f05c48aba4dea93763a39dddb633d)
- Dehradun: only 9.5% of illiterate patients understood all 10 standard pictograms, even
  after explanation, so we use no picture symbols.
  [PMC3122047](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3122047/)
- US studies: the odds of stopping a medicine rose 34% after its colour changed and 66%
  after its shape changed.
  [ScienceDaily](https://www.sciencedaily.com/releases/2014/07/140714213630.htm)
- US trial of automated reminder calls, 21,752 adults: adherence rose only 1.6 to 3.7
  points. So "haan" is not our proof; tablet counts are.
  [AJMC](https://www.ajmc.com/view/improving-adherence-to-cardiovascular-disease-medications-with-information-technology)
- About 14% of Indians aged 50 and above have impaired vision.
  [National survey 2015 to 2019](https://indiavisionatlasnpcb.aiims.edu/?p=747)
- 5.57 crore people on BP treatment and 3.39 crore on diabetes treatment in government
  facilities. [PIB, Feb 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2243768&reg=3&lang=1)

## 12. Commands

```bash
npm install          # once
npm run dev          # server on :8080 and pages on :5173, both reloading
npm test             # 278 tests
npm run typecheck
npm run build        # dist/server.mjs and dist/public
npm start            # run the build on :8080
docker compose up --build   # what the judges run; open http://localhost:8080
```
