import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  SLOTS,
  SLOT_TIME,
  getPack,
  tabletsLeft,
  type Alert,
  type AnswerKind,
  type CallRecord,
  type ClockView,
  type DoseEvent,
  type DoseStatus,
  type Medicine,
  type Pack,
  type PatientView,
  type Slot,
} from "@dawa/core";
import { ApiError, api } from "../api";
import { CueMark, Icon, Shell, slotLabel, useConfig, useLanguage } from "../components/ui";

/*
 * What the family sees: today's doses, alerts, how long the tablets last, and the calls.
 *
 * One rule shapes the wording. A "yes" on the phone is not proof that a tablet was
 * swallowed, so this page says "said yes" and never calls a dose done. The count of tablets
 * that should be left is how the family checks the truth.
 */

/** How often to ask the server again, so the page follows a call running in another tab. */
const REFRESH_MS = 3000;

/* ---------- dates and times, in the patient's time zone ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayMonth = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/**
 * The patient's time zone, as milliseconds ahead of UTC. The server sends its clock both as
 * local time and as a moment in UTC; the gap between them is the zone. Times on this page
 * are the patient's, wherever the family's own phone happens to be.
 */
function zoneOf(clock: ClockView): number {
  const quarterHour = 15 * 60_000;
  return Math.round((Date.parse(`${clock.date}T${clock.hhmm}:00Z`) - Date.parse(clock.iso)) / quarterHour) * quarterHour;
}

function localOf(iso: string, zone: number) {
  const at = new Date(Date.parse(iso) + zone).toISOString();
  return { date: at.slice(0, 10), hhmm: at.slice(11, 16) };
}

/** "08:30", or "27 Nov, 21:00" for another day. */
function when(iso: string, clock: ClockView): string {
  const at = localOf(iso, zoneOf(clock));
  return at.date === clock.date ? at.hhmm : `${dayMonth(at.date)}, ${at.hhmm}`;
}

const qty = (n: number) => (n === 0.5 ? "½" : n === 1.5 ? "1½" : Number.isInteger(n) ? String(n) : `${Math.floor(n)}½`);
const tablets = (n: number) => `${qty(n)} ${n > 1 ? "tablets" : "tablet"}`;
const spaced = (phone: string) => (phone.length === 10 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone);

/* ---------- wording ---------- */

type Tone = "ok" | "wait" | "idle" | "bad" | "warn" | "info";

/** Each dose as a dot and two words. Never "taken": a yes on the phone is not proof. */
const DOSE: Record<DoseStatus, { label: string; dot: string }> = {
  said_yes: { label: "Said yes", dot: "bg-ok" },
  later: { label: "Said later", dot: "bg-[#eab308]" },
  pending: { label: "Not yet", dot: "bg-muted/35" },
  missed: { label: "No yes", dot: "bg-danger" },
  unwell: { label: "Felt unwell", dot: "border-[3px] border-danger bg-white" },
};

const ALERT: Record<Alert["type"], { tone: Tone; title: string }> = {
  unwell: { tone: "bad", title: "Feels unwell" },
  missed: { tone: "warn", title: "No yes for a dose" },
  no_answer: { tone: "warn", title: "Did not pick up" },
  practice_failed: { tone: "warn", title: "Could not find a medicine" },
  refill: { tone: "info", title: "Tablets are running out" },
};

const TONE: Record<Tone, string> = {
  ok: "border-ok/25 bg-ok-soft text-ok",
  wait: "border-[#eab308]/40 bg-[#fdf6d8] text-[#7a5a00]",
  idle: "border-line bg-white text-muted",
  bad: "border-danger/30 bg-danger-soft text-danger",
  warn: "border-amber/25 bg-amber-soft text-amber",
  info: "border-teal/25 bg-teal-soft text-teal-deep",
};

/** How a call ended, in plain words. */
function outcomeOf(call: CallRecord): { text: string; tone: Tone } {
  if (call.status === "ringing") return { text: "Ringing now", tone: "info" };
  if (call.status === "active") return { text: "On the call now", tone: "info" };
  switch (call.outcome) {
    case "said_yes":
      return { text: "Said yes", tone: "ok" };
    case "later":
      return { text: "Said later", tone: "wait" };
    case "unwell":
      return { text: "Said they feel unwell", tone: "bad" };
    case "unclear":
      return { text: "No clear answer", tone: "warn" };
    case "no_answer":
      return { text: "Not picked up", tone: "warn" };
    case "practice_ok":
      return { text: "Found every medicine", tone: "ok" };
    case "practice_failed":
      return { text: "Could not find a medicine", tone: "warn" };
    default:
      return { text: "Ended", tone: "idle" };
  }
}

/** How our rules sorted what was said. */
const SORTED: Record<AnswerKind, string> = {
  yes: "counted as yes",
  later: "counted as later",
  repeat: "asked to hear it again",
  unwell: "counted as unwell",
  unclear: "not clear, so not a yes",
};

/* ---------- the page ---------- */

export function Family() {
  const { id = "" } = useParams();
  const [view, setView] = useState<PatientView | null>(null);
  const [problem, setProblem] = useState<"missing" | "offline" | null>(null);
  // Only demo mode has a sample patient to point to.
  const demo = useConfig().config?.demoMode ?? false;
  // Names, alerts and what the calls said are shown in the app's language, never in two at once.
  const { lang, pack, shown, labelOf, nameOf } = useLanguage();

  useEffect(() => {
    let alive = true;
    let asking = false;
    setView(null);
    setProblem(null);
    const ask = async () => {
      if (asking) return;
      asking = true;
      try {
        const next = await api.patient(id);
        if (!alive) return;
        setView(next);
        setProblem(null);
      } catch (err) {
        if (alive) setProblem(err instanceof ApiError && err.status === 404 ? "missing" : "offline");
      } finally {
        asking = false;
      }
    };
    void ask();
    const timer = window.setInterval(() => void ask(), REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [id]);

  if (problem === "missing")
    return (
      <Shell>
        <Empty title="No patient here">
          This link does not match a saved plan. <Go to="/counter">Record a plan at the pharmacy</Go>
          {demo ? (
            <>
              , or <Go to="/family/sample">see the sample patient</Go>
            </>
          ) : null}
          .
        </Empty>
      </Shell>
    );

  if (!view)
    return (
      <Shell>
        <Empty title={problem === "offline" ? "The server cannot be reached" : "Loading…"}>{problem === "offline" ? "Trying again every few seconds." : "Fetching today's doses."}</Empty>
      </Shell>
    );

  const { patient, plan, clock } = view;
  const name = labelOf(patient.label);
  /** A sentence the server wrote in the patient's language, in the app's. */
  const inWords = (text: string, gloss?: string) => shown(text, gloss, patient.label);
  // The calls are in the patient's language. In English, this page shows what they said in English.
  const translated = lang === "en" && getPack(patient.language).code !== "en";

  return (
    <Shell>
      {/* ---------- who ---------- */}
      <section className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-[0.86rem] font-[680] tracking-[0.08em] text-teal uppercase">The family's view</p>
          <h1 className="native mt-2 text-[clamp(2.1rem,1.5rem+2.8vw,3.2rem)] leading-[1.15] font-[760] break-words">{name}</h1>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[0.86rem] font-[600]">
            <Fact>
              <Icon name="phone" size={15} /> <span className="tabular-nums">{spaced(patient.phone)}</span>
            </Fact>
            <Fact>
              Calls in <span className="native">{nameOf(patient.language)}</span>
            </Fact>
            <Fact>{patient.callTo === "helper" ? "Calls go to the person who gives the medicine" : "Calls go to the patient"}</Fact>
            {plan ? (
              <Fact tone={patient.practiceDone ? "ok" : "warn"}>
                {patient.practiceDone ? <Icon name="check" size={14} /> : <Icon name="clock" size={14} />}
                {patient.practiceDone ? "Practice call done" : "Practice call not done yet"}
              </Fact>
            ) : null}
          </div>
        </div>
        <div className="rounded-card border border-line bg-white px-5 py-3 text-right">
          <p className="flex items-center justify-end gap-2 text-[0.8rem] font-[640] text-muted">
            <span className={`size-2 rounded-full ${problem === "offline" ? "bg-amber" : "bg-teal"}`} />
            {problem === "offline" ? "Not updating: server not reached" : clock.demo ? "Demo clock" : "The patient's time"}
          </p>
          <p className="text-[2rem] leading-none font-[740] tracking-[-0.02em] tabular-nums">{clock.hhmm}</p>
          <p className="mt-1 text-[0.84rem] text-muted">{dayMonth(clock.date)}</p>
        </div>
      </section>

      {!plan ? (
        <div className="mt-8">
          <Empty title="No plan yet">
            Nothing has been recorded for this number. <Go to="/counter">Record the plan at the pharmacy</Go>.
          </Empty>
        </div>
      ) : (
        <>
          <Alerts alerts={view.alerts} clock={clock} label={name} inWords={inWords} />
          <Today medicines={plan.medicines} doses={view.today.doses} date={view.today.date} clock={clock} pack={pack} />

          <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:items-start">
            <Supply view={view} pack={pack} />
            <Calls calls={view.calls} clock={clock} answers={patient.callTo === "helper" ? "Helper" : name} inWords={inWords} spokenIn={translated ? getPack(patient.language).nativeName : null} />
          </div>

          <section className="mt-9 flex flex-wrap gap-2.5">
            <Link to="/counter" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-teal px-5 text-[0.98rem] font-[640] text-white transition-colors hover:bg-teal-deep">
              <Icon name="counter" size={18} /> Record the plan again
            </Link>
            <Link to={`/phone/${patient.id}`} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-ink/20 bg-white px-5 text-[0.98rem] font-[640] transition-colors hover:border-ink/60">
              <Icon name="call" size={18} /> Open the patient's phone
            </Link>
          </section>
          <p className="mt-3 text-[0.84rem] text-muted">
            This plan was read back and confirmed by {plan.confirmedBy === "family" ? "the family, against the prescription" : "the medicine giver"}. Its calls started on {dayMonth(plan.startDate)}.
          </p>
        </>
      )}
    </Shell>
  );
}

/* ---------- alerts ---------- */

function Alerts({ alerts, clock, label, inWords }: { alerts: Alert[]; clock: ClockView; label: string; inWords: (text: string, gloss?: string) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? alerts : alerts.slice(0, 4);
  return (
    <section className="mt-8" aria-live="polite">
      <Heading>Alerts</Heading>
      {!alerts.length ? (
        <p className="mt-3 rounded-card border border-dashed border-ink/20 px-5 py-4 text-[0.94rem] text-muted">
          Nothing to tell. You are told here when there is no yes for a dose, when <span className="native">{label}</span> says they feel unwell, and five days before the tablets run out.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {shown.map((alert) => {
            const kind = ALERT[alert.type];
            return (
              <li key={alert.id} className={`animate-rise flex gap-3.5 rounded-card border px-5 py-4 ${TONE[kind.tone]}`}>
                <Icon name={alert.type === "refill" ? "clock" : "alert"} size={21} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[0.8rem] font-[680] tracking-[0.05em] uppercase">
                    <span>{kind.title}</span>
                    <span className="font-[560] tracking-normal normal-case opacity-80">{when(alert.createdAt, clock)}</span>
                  </p>
                  <p className="native mt-1 text-[1.08rem] font-[640] break-words text-ink">{inWords(alert.message, alert.gloss)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {alerts.length > 4 ? (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 rounded-full px-3 py-1.5 text-[0.88rem] font-[640] text-teal-deep hover:bg-teal-soft">
          {all ? "Show fewer" : `Show all ${alerts.length}`}
        </button>
      ) : null}
    </section>
  );
}

/* ---------- today ---------- */

function Today({ medicines, doses, date, clock, pack }: { medicines: Medicine[]; doses: DoseEvent[]; date: string; clock: ClockView; pack: Pack }) {
  const doseAt = (slot: Slot) => doses.find((d) => d.slot === slot);
  const columns = "grid grid-cols-3 gap-x-2 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] sm:gap-x-3";
  return (
    <section className="mt-8">
      <Heading>
        Today <span className="font-[520] text-muted">· {dayMonth(date)}</span>
      </Heading>
      <div className="mt-3 overflow-hidden rounded-card border border-line bg-white">
        <div className={`${columns} border-b border-line bg-paper/60 px-4 py-2.5 text-center sm:px-5`}>
          <span className="max-sm:hidden" />
          {SLOTS.map((slot) => {
            const dose = doseAt(slot);
            const again = dose?.nextCallAt && (dose.status === "later" || dose.status === "pending") ? when(dose.nextCallAt, clock) : null;
            return (
              <p key={slot} className="text-[0.84rem] leading-tight font-[680]">
                {slotLabel(slot)}
                <span className="block text-[0.76rem] font-[520] text-muted tabular-nums">{again ? `call again ${again}` : `call at ${SLOT_TIME[slot]}`}</span>
              </p>
            );
          })}
        </div>
        <ul>
          {medicines.map((medicine, i) => {
            const first = SLOTS.find((slot) => medicine.doses[slot] > 0);
            const name = pack.cue(medicine.cue, "name", first);
            return (
              <li key={medicine.id} className={`${columns} items-center px-4 py-3.5 sm:px-5 ${i ? "border-t border-line" : ""}`}>
                <div className="col-span-3 flex min-w-0 items-center gap-3 max-sm:mb-2.5 sm:col-span-1">
                  <span className="shrink-0 rounded-xl bg-paper p-1">
                    <CueMark cue={medicine.cue} slot={first} size={42} />
                  </span>
                  <span className="native min-w-0 text-[1.02rem] leading-snug font-[660] break-words first-letter:uppercase">{name}</span>
                </div>
                {SLOTS.map((slot) => (
                  <DoseCell key={slot} amount={medicine.doses[slot]} dose={doseAt(slot)} label={`${name}, ${slotLabel(slot).toLowerCase()}`} />
                ))}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2.5 text-[0.86rem] leading-relaxed text-muted">
        "Said yes" is what was said on the phone. It is not proof that the tablet was swallowed: the count of tablets below is how you check.
      </p>
    </section>
  );
}

function DoseCell({ amount, dose, label }: { amount: number; dose: DoseEvent | undefined; label: string }) {
  // no tablet at this time of day: nothing to show
  if (!amount) return <span aria-hidden="true" />;
  const look = dose ? DOSE[dose.status] : { label: "No call today", dot: "border-2 border-dashed border-muted/50 bg-white" };
  return (
    <div className="flex flex-col items-center gap-1 text-center" role="img" aria-label={`${label}: ${look.label}, ${tablets(amount)}`}>
      <span className={`size-4 rounded-full ${look.dot}`} />
      <span className="text-[0.82rem] leading-tight font-[660]">{look.label}</span>
      <span className="text-[0.74rem] leading-none text-muted">{tablets(amount)}</span>
    </div>
  );
}

/* ---------- supply ---------- */

function Supply({ view, pack }: { view: PatientView; pack: Pack }) {
  const { plan, supply, today } = view;
  if (!plan || !supply) return null;
  const left = supply.daysLeft;
  return (
    <section>
      <Heading>Supply</Heading>
      <div className={`mt-3 rounded-card border px-5 py-4 ${supply.warn ? TONE.info : "border-line bg-white"}`}>
        <p className="text-[1.15rem] leading-snug font-[680] text-ink">
          {left > 0 ? `Tablets last until ${dayMonth(supply.lastDay)}.` : `The tablets ran out on ${dayMonth(supply.lastDay)}.`}{" "}
          {left > 0 ? <span className={supply.warn ? "text-teal-deep" : "text-muted"}>{left === 1 ? "Today is the last day." : `${left} days left.`}</span> : null}
        </p>
        {supply.warn ? <p className="mt-1 text-[0.9rem] text-ink/70">Time to buy more, and to record the new plan at the pharmacy.</p> : null}
      </div>
      <ul className="mt-2.5 grid gap-2">
        {plan.medicines.map((medicine) => {
          const first = SLOTS.find((slot) => medicine.doses[slot] > 0);
          const count = tabletsLeft(medicine, plan.startDate, today.date);
          return (
            <li key={medicine.id} className="flex items-center gap-3.5 rounded-card border border-line bg-white px-4 py-3">
              <span className="shrink-0 rounded-xl bg-paper p-1">
                <CueMark cue={medicine.cue} slot={first} size={40} />
              </span>
              <p className="min-w-0 flex-1 text-[0.92rem] leading-snug text-muted">
                <span className="native block font-[660] break-words text-ink first-letter:uppercase">{pack.cue(medicine.cue, "name", first)}</span>
                If every dose was taken, about <span className="font-[720] text-ink tabular-nums">{qty(count)}</span> {count === 1 ? "tablet" : "tablets"} should be left today.
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2.5 text-[0.86rem] leading-relaxed text-muted">Count what is left in each strip. More tablets than this means doses were missed, whatever was said on the phone.</p>
    </section>
  );
}

/* ---------- calls ---------- */

function Calls({
  calls,
  clock,
  answers,
  inWords,
  spokenIn,
}: {
  calls: CallRecord[];
  clock: ClockView;
  answers: string;
  inWords: (text: string, gloss?: string) => string;
  /** The language of the calls, when this page shows them in another. */
  spokenIn: string | null;
}) {
  return (
    <section>
      <Heading>Calls</Heading>
      {spokenIn && calls.length ? (
        <p className="mt-1 text-[0.86rem] text-muted">
          The calls are spoken in <span className="native">{spokenIn}</span>. What the call says is shown here in English; an answer is shown as it was heard.
        </p>
      ) : null}
      {!calls.length ? (
        <p className="mt-3 rounded-card border border-dashed border-ink/20 px-5 py-4 text-[0.94rem] text-muted">No calls yet today. Each call appears here with what was said.</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {calls.map((call) => {
            const outcome = outcomeOf(call);
            return (
              <li key={call.id}>
                <details className="group rounded-card border border-line bg-white open:pb-1">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="w-12 shrink-0 text-[0.86rem] leading-tight font-[640] text-muted tabular-nums sm:w-[4.6rem]">{when(call.startedAt, clock)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.98rem] leading-tight font-[660]">{call.purpose === "practice" ? "Practice call" : `${call.slot ? slotLabel(call.slot) : "Medicine"} medicine call`}</span>
                      <span className="block text-[0.8rem] text-muted">{call.channel === "sarvam_phone" ? "Real phone" : "On-screen phone"}</span>
                    </span>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[0.8rem] font-[660] ${TONE[outcome.tone]}`}>{outcome.text}</span>
                    <Icon name="arrow" size={16} className="shrink-0 rotate-90 text-muted transition-transform group-open:-rotate-90" />
                  </summary>
                  {call.turns.length ? (
                    <ol className="grid gap-1.5 border-t border-line px-4 pt-3 pb-3">
                      {call.turns.map((turn, i) => (
                        <li key={i} className={`max-w-[92%] rounded-2xl px-3.5 py-2 ${turn.who === "patient" ? "justify-self-end bg-teal-soft" : "justify-self-start bg-paper"}`}>
                          <p className="text-[0.72rem] font-[680] tracking-[0.05em] text-muted uppercase">
                            {turn.who === "patient" ? <span className="native tracking-normal normal-case">{answers}</span> : "The call"}
                            {turn.kind ? <span className="ml-2 font-[600] tracking-normal text-teal-deep normal-case">{SORTED[turn.kind]}</span> : null}
                          </p>
                          <p className="native text-[0.98rem] font-[600] break-words">{turn.who === "patient" ? turn.text : inWords(turn.text, turn.gloss)}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="border-t border-line px-4 py-3 text-[0.9rem] text-muted">{call.status === "ringing" ? "Not picked up yet." : "Nothing was said on this call."}</p>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- small pieces ---------- */

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="text-[1.15rem] font-[720] tracking-[-0.01em]">{children}</h2>;
}

function Fact({ children, tone = "idle" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${TONE[tone]} ${tone === "idle" ? "text-ink/80" : ""}`}>{children}</span>;
}

function Go({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-[640] text-teal-deep underline decoration-teal/40 underline-offset-4 hover:decoration-teal">
      {children}
    </Link>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-ink/25 bg-white p-8 text-center">
      <h1 className="text-[1.5rem] font-[720]">{title}</h1>
      <p className="mt-2 text-muted">{children}</p>
    </div>
  );
}
