import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PatientSummary } from "@dawa/core";
import { api } from "../api";
import { Icon, ServicePills, Shell, useConfig, useLanguage, usePatientLinks } from "../components/ui";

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

const DOORS = [
  {
    to: "/counter",
    icon: "counter" as const,
    step: "Once a month",
    title: "At the medicine counter",
    body: "The medicine giver explains each strip aloud. The page listens, reads the plan back, and saves it only after \"sahi hai\".",
    cta: "Record a plan by voice",
  },
  {
    to: "/phone/sample",
    icon: "call" as const,
    step: "Every day",
    title: "The patient's phone",
    body: "A keypad phone rings at medicine time. The call names the marked strip in the patient's own language and asks \"Dawa le li?\"",
    cta: "Hear the reminder call",
  },
  {
    to: "/family/sample",
    icon: "family" as const,
    step: "Any time",
    title: "The family's view",
    body: "Today's doses, missed calls, and a warning when a parent says they feel unwell or the tablets are running out.",
    cta: "See what the family sees",
  },
];

export function Home() {
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  useEffect(() => {
    api.patients().then(setPatients).catch(() => {});
  }, []);
  const others = patients.filter((p) => p.id !== "sample");
  // Demo mode shows the sample patient. Live, the doors lead to the plan this browser recorded, once there is one.
  const patient = usePatientLinks();
  const { config } = useConfig();
  const { pack, labelOf } = useLanguage();
  const doors = DOORS.map((d) => (d.to === "/counter" ? d : patient ? { ...d, to: d.to.replace("sample", patient) } : { ...d, to: "/counter", cta: "Record a plan first" }));

  return (
    <Shell>
      <section className="max-w-[46rem]">
        <p className="text-[0.86rem] font-[680] tracking-[0.08em] text-teal uppercase">Voice-first · Healthcare</p>
        <h1 className="mt-3 text-[clamp(2.3rem,1.5rem+3.6vw,4rem)] leading-[1.02] font-[780] tracking-[-0.035em]">
          Dawa Li? <span className="native font-[700] text-teal">दवा ली?</span>
        </h1>
        <p className="mt-4 text-[clamp(1.08rem,1rem+0.4vw,1.3rem)] leading-relaxed text-muted">
          A phone call that tells older patients who cannot read which tablet to take, in their own language, and tells the family when a dose is missed.
        </p>
      </section>

      <section className="mt-9 grid gap-4 md:grid-cols-3">
        {doors.map((d, i) => (
          <Link
            key={d.title}
            to={d.to}
            className="group flex flex-col rounded-card border border-line bg-white p-6 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-teal"
          >
            <div className="flex items-center justify-between">
              <span className="grid size-12 place-items-center rounded-2xl bg-teal-soft text-teal-deep">
                <Icon name={d.icon} size={24} />
              </span>
              <span className="text-[0.8rem] font-[660] text-muted">
                {i + 1} · {d.step}
              </span>
            </div>
            <h2 className="mt-5 text-[1.3rem] leading-tight font-[720] tracking-[-0.02em]">{d.title}</h2>
            <p className="mt-2 flex-1 text-[0.98rem] leading-relaxed text-muted">{d.body}</p>
            <span className="mt-5 inline-flex items-center gap-2 font-[660] text-teal-deep">
              {d.cta} <Icon name="arrow" size={18} className="transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </section>

      {config?.demoMode ? (
        <section className="mt-8 rounded-card border border-line bg-white p-6">
          <h2 className="text-[1.05rem] font-[700]">Try it in a minute</h2>
          <p className="mt-1 text-[0.93rem] text-muted">No microphone is needed: every question can also be answered by tapping.</p>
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
        </section>
      ) : null}

      <section className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="rounded-card border border-line bg-white p-6">
          <h2 className="text-[1.05rem] font-[700]">What is switched on</h2>
          <p className="mt-1 text-[0.93rem] text-muted">
            Everything works with no keys. Wispr Flow needs none either: it types what is said into the counter's text box. Add Sarvam keys to .env for Indian-language speech and real phone calls.
          </p>
          <div className="mt-4">
            <ServicePills />
          </div>
        </div>
        <div className="rounded-card bg-ink p-6 text-white">
          <h2 className="text-[1.05rem] font-[700]">What it will never do</h2>
          <ul className="mt-3 grid gap-2 text-[0.95rem] text-white/80">
            <li>Give medical advice, or change a dose.</li>
            <li>Count silence or an unclear answer as "yes".</li>
            <li>Let an AI model write what the patient hears. Every sentence is fixed.</li>
          </ul>
        </div>
      </section>

      {others.length ? (
        <section className="mt-8">
          <h2 className="text-[1.05rem] font-[700]">Plans recorded here</h2>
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
        </section>
      ) : null}

      <p className="mt-10 text-[0.86rem] text-muted">A working prototype for the Scaler × Wispr Flow "India Runs on Voice" hackathon. It is not a medical device and is not for use with real patients yet.</p>
    </Shell>
  );
}
