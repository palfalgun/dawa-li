import { motion, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { PatientSummary } from "@dawa/core";
import { api } from "../api";
import counterEn from "../assets/steps/counter-en.jpg";
import counterHi from "../assets/steps/counter-hi.jpg";
import familyEn from "../assets/steps/family-en.jpg";
import familyHi from "../assets/steps/family-hi.jpg";
import phone from "../assets/steps/phone.jpg";
import { Capsule } from "../components/Capsule";
import { Steps, TILES, type Step } from "../components/Steps";
import { TextRotate } from "../components/TextRotate";
import { Icon, PATIENT_LABELS, ServicePills, Shell, useConfig, useLanguage, usePatientLinks } from "../components/ui";

/*
 * The first page, in two sections. First what the product is: the call's question, one
 * sentence, one button into the working demo, a capsule that closes beside them, and the
 * three steps. Then the demo itself: how to try it in a minute, and what is switched on.
 * Nobody is dropped into a page of controls without being told what they are looking at.
 */

/**
 * For someone who has just started the app and has a minute. Demo mode only: it leans on the
 * sample patient. `yes` is the answer button as the phone page shows it in the app's language.
 */
const tryIt = (yes: string) => [
  {
    to: "/phone/sample",
    title: "Hear the call",
    body: (
      <>
        Open the patient's phone, press <b>8:00 am</b>, then <b>Answer</b>. Say "haan", or tap <b className="native">{yes}</b>.
      </>
    ),
  },
  {
    to: "/counter",
    title: "Record a plan",
    body: (
      <>
        Press <b>Start</b>. Speak, or tap <b>Try a sample</b> at each step. At the medicine step you can dictate the whole prescription into the text box with Wispr Flow.
      </>
    ),
  },
  {
    to: "/family/sample",
    title: "See the family's view",
    body: <>Today's doses, the alerts, the tablets that should be left, and what was said on each call.</>,
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
/** The opening lines come in one after another. */
const opening = { hidden: {}, shown: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } } };
const line = { hidden: { opacity: 0, y: 14 }, shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } } };

/**
 * A part of the page that rises into place when it is scrolled to, once. It is never hidden
 * while it waits: a page that is printed, or read by something that does not scroll, shows it all.
 */
function Reveal({ children, className, id, labelledBy }: { children: ReactNode; className?: string; id?: string; labelledBy?: string }) {
  return (
    <motion.section
      id={id}
      aria-labelledby={labelledBy}
      initial={{ y: 24 }}
      whileInView={{ y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.6, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.section>
  );
}

/**
 * The question every reminder ends on, asked of each of the six names a family can choose
 * at the counter: "Papa, did you take your medicine?", then Maa, Dada and the rest. The
 * question is the pack's own sentence and the names are the counter's, so both follow the
 * app's language.
 *
 * The name changes by itself, so it has to be possible to make it stand still. It does while
 * the pointer is on the line and while the line is off the screen. The button after it, which
 * the Tab key brings into view, stops it for good. For someone who has asked their device for
 * less movement it never starts.
 */
function Asked() {
  const { lang, pack } = useLanguage();
  const calm = useReducedMotion();
  const line = useRef<HTMLParagraphElement>(null);
  const onScreen = useInView(line, { amount: 0.6 });
  const [pointedAt, setPointedAt] = useState(false);
  const [stopped, setStopped] = useState(false);
  // Hindi letters hang from their top line, and the room above that line is kept for vowel signs. The box is padded to match.
  const padding = lang === "hi" ? "pt-[0.16em]" : "py-[0.06em]";
  /** Whether the question's first letter has a small form. A Hindi letter has none, and is not touched. */
  const first = pack.call.ask.charAt(0);
  const small = first !== first.toLowerCase();

  return (
    <p
      ref={line}
      lang={lang}
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
      className={`relative w-fit max-w-full text-[clamp(1.15rem,0.92rem+1.15vw,1.85rem)] font-[720] ${lang === "hi" ? "native" : "leading-snug tracking-[-0.02em]"}`}
    >
      <span className="whitespace-nowrap">
        <TextRotate
          texts={PATIENT_LABELS.map((label) => label[lang])}
          auto={!calm && onScreen && !pointedAt && !stopped}
          rotationInterval={2600}
          staggerDuration={0.03}
          staggerFrom="last"
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "-120%" }}
          transition={{ type: "spring", damping: 30, stiffness: 400 }}
          mainClassName={`justify-center rounded-[0.4em] bg-teal px-[0.42em] text-white ${padding}`}
          splitLevelClassName="overflow-hidden"
        />
        <span className="ml-[0.05em]">,</span>
      </span>{" "}
      {/* The pack's sentence as it is. Only on the screen does its first letter follow the comma in small. */}
      <span className={small ? "inline-block first-letter:lowercase" : "inline-block"}>{pack.call.ask}</span>
      {calm ? null : (
        <button
          type="button"
          lang="en"
          onClick={() => setStopped(!stopped)}
          className="sr-only select-none focus-visible:not-sr-only focus-visible:absolute focus-visible:top-full focus-visible:left-0 focus-visible:z-10 focus-visible:mt-1.5 focus-visible:rounded-full focus-visible:bg-ink focus-visible:px-4 focus-visible:py-2 focus-visible:text-[0.9rem] focus-visible:font-[640] focus-visible:tracking-normal focus-visible:whitespace-nowrap focus-visible:text-white"
        >
          {stopped ? "Let the name change again" : "Stop the name changing"}
        </button>
      )}
    </p>
  );
}

export function Home() {
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  useEffect(() => {
    api.patients().then(setPatients).catch(() => {});
  }, []);
  const others = patients.filter((p) => p.id !== "sample");
  // Demo mode shows the sample patient. Live, the links lead to the plan this browser recorded, once there is one.
  const patient = usePatientLinks();
  const { config } = useConfig();
  const { lang, pack, labelOf } = useLanguage();
  const demo = Boolean(config?.demoMode);
  /** A step that needs a patient leads to the counter until there is one. */
  const go = (page: "phone" | "family", cta: string) => (patient ? { to: `/${page}/${patient}`, cta } : { to: "/counter", cta: "Record a plan first" });

  const steps: Step[] = [
    {
      when: "Once a month",
      title: ["Hospital", "pharmacy"],
      body: 'The medicine giver explains each strip aloud. The page listens, reads the plan back, and saves it only after "sahi hai".',
      to: "/counter",
      cta: "Record a plan by voice",
      image: lang === "hi" ? counterHi : counterEn,
      alt: "The pharmacy page reading one medicine back and asking whether it is right",
      tiles: TILES.bands,
    },
    {
      when: "Every day",
      title: ["Patient's", "phone"],
      body: 'A keypad phone rings at medicine time. The call names the marked strip in the patient\'s own language and asks "Dawa le li?"',
      ...go("phone", "Hear the reminder call"),
      image: phone,
      alt: "A hand holding a small keypad phone that shows a call from Dawa Li",
      tiles: TILES.tall,
    },
    {
      when: "Any time",
      title: ["Family's", "view"],
      body: "Today's doses, missed calls, and a warning when a parent says they feel unwell or the tablets are running out.",
      ...go("family", "See what the family sees"),
      image: lang === "hi" ? familyHi : familyEn,
      alt: "The family page with an alert and today's doses for three medicines",
      tiles: TILES.grid,
    },
  ];

  /** The button into the working demo: the call, which is the heart of it. Live, there is no sample to open. */
  const start = demo ? { to: "/phone/sample", label: "Try the live demo" } : { to: "/counter", label: "Record a plan" };

  function toSteps() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("how-it-works")?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }

  return (
    <Shell wide>
      {/* ---------- section 1: what it is ---------- */}
      <motion.section variants={opening} initial="hidden" animate="shown" className="pt-2 sm:pt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-center lg:gap-x-10 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="max-w-[46rem]">
          <motion.p variants={line} className="text-[0.86rem] font-[680] tracking-[0.08em] text-teal uppercase">
            Voice-first · Healthcare
          </motion.p>
          <motion.h1 variants={line} className="mt-3 text-[clamp(2.3rem,1.5rem+3.6vw,4rem)] leading-[1.02] font-[780] tracking-[-0.035em]">
            Dawa Li? <span className="native font-[700] text-teal">दवा ली?</span>
          </motion.h1>
          <motion.div variants={line} className="mt-3 sm:mt-4">
            <Asked />
          </motion.div>
          <motion.p variants={line} className="mt-4 text-[clamp(1.08rem,1rem+0.4vw,1.3rem)] leading-relaxed text-muted">
            A phone call that tells older patients who cannot read which tablet to take, in their own language, and tells the family when a dose is missed.
          </motion.p>
          <motion.div variants={line} className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2.5">
            <Link to={start.to} className="group inline-flex min-h-14 items-center gap-2.5 rounded-full bg-teal px-7 text-[1.08rem] font-[680] text-white transition-colors hover:bg-teal-deep">
              {start.label} <Icon name="arrow" size={20} className="transition-transform group-hover:translate-x-1" />
            </Link>
            <button type="button" onClick={toSteps} className="inline-flex min-h-14 items-center gap-2 rounded-full px-5 text-[1rem] font-[640] text-ink/80 transition-colors hover:bg-ink/6 hover:text-ink">
              See how it works <Icon name="arrow" size={18} className="rotate-90" />
            </button>
          </motion.div>
          <motion.p variants={line} className="mt-3 text-[0.9rem] text-muted">
            {demo ? "It runs right here with a sample patient. No sign-up, and no microphone needed." : "A plan recorded at the pharmacy starts the daily calls."}
          </motion.p>
        </div>
        {/* Beside the words on a wide screen, and under them on a narrow one, where it closes when it is scrolled to. */}
        <Capsule className="mx-auto mt-10 block w-full max-w-[19rem] lg:mt-0 lg:max-w-none" />
      </motion.section>

      <Reveal id="how-it-works" labelledBy="how-it-works-title" className="mt-14 scroll-mt-6 sm:mt-20 sm:scroll-mt-24">
        <h2 id="how-it-works-title" className="mb-8 text-[0.86rem] font-[680] tracking-[0.08em] text-muted uppercase">
          How it works, in three steps
        </h2>
        <Steps steps={steps} />
      </Reveal>

      {/* ---------- section 2: the working demo ---------- */}
      <Reveal labelledBy="demo-title" className="mt-16 border-t border-line pt-10 sm:mt-24 sm:pt-14">
        <p className="text-[0.86rem] font-[680] tracking-[0.08em] text-teal uppercase">The working demo</p>
        <h2 id="demo-title" className="mt-2 text-[clamp(1.6rem,1.3rem+1.4vw,2.2rem)] leading-tight font-[760] tracking-[-0.025em]">
          {demo ? "Try it in a minute" : "What this server can do"}
        </h2>

        {demo ? (
          <div className="mt-6 rounded-card border border-line bg-white p-6">
            <p className="text-[0.93rem] text-muted">No microphone is needed: every question can also be answered by tapping.</p>
            <ol className="mt-4 grid gap-x-6 gap-y-4 md:grid-cols-3">
              {tryIt(pack.chips.yes).map((step, i) => (
                <li key={step.to} className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-soft text-[0.86rem] font-[720] text-teal-deep">{i + 1}</span>
                  <p className="min-w-0 text-[0.95rem] leading-relaxed text-muted">
                    <Link to={step.to} className="font-[680] text-teal-deep underline decoration-teal/30 underline-offset-4 hover:decoration-teal">
                      {step.title}
                    </Link>
                    . <span className="[&_b]:font-[650] [&_b]:text-ink">{step.body}</span>
                  </p>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="rounded-card border border-line bg-white p-6">
            <h3 className="text-[1.05rem] font-[700]">What is switched on</h3>
            <p className="mt-1 text-[0.93rem] text-muted">
              Everything works with no keys. Wispr Flow needs none either: it types what is said into the pharmacy page's text box. Add Sarvam keys to .env for Indian-language speech and real phone calls.
            </p>
            <div className="mt-4">
              <ServicePills />
            </div>
          </div>
          <div className="rounded-card bg-ink p-6 text-white">
            <h3 className="text-[1.05rem] font-[700]">What it will never do</h3>
            <ul className="mt-3 grid gap-2 text-[0.95rem] text-white/80">
              <li>Give medical advice, or change a dose.</li>
              <li>Count silence or an unclear answer as "yes".</li>
              <li>Let an AI model write what the patient hears. Every sentence is fixed.</li>
            </ul>
          </div>
        </div>

        {others.length ? (
          <div className="mt-8">
            <h3 className="text-[1.05rem] font-[700]">Plans recorded here</h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {others.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 rounded-card border border-line bg-white px-5 py-4">
                  <span>
                    <span className="native font-[660]">{labelOf(p.label)}</span>
                    <span className="ml-2 text-[0.9rem] text-muted">
                      {p.phone} · {p.medicines} medicines
                    </span>
                  </span>
                  <span className="flex gap-2 text-[0.9rem] font-[640] text-teal-deep">
                    <Link to={`/phone/${p.id}`} className="rounded-full px-3 py-1.5 hover:bg-teal-soft">
                      Phone
                    </Link>
                    <Link to={`/family/${p.id}`} className="rounded-full px-3 py-1.5 hover:bg-teal-soft">
                      Family
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Reveal>

      <p className="mt-10 text-[0.86rem] text-muted">A working prototype for the Scaler × Wispr Flow "India Runs on Voice" hackathon. It is not a medical device and is not for use with real patients yet.</p>
    </Shell>
  );
}
