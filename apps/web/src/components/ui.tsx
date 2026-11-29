import { createContext, useContext, useEffect, useState, type ReactNode, type Ref } from "react";
import { Link, useLocation } from "react-router-dom";
import { COLOUR_HEX, SLOTS, en, getPack, isColour, type ConfigView, type Cue, type Medicine, type Pack, type Slot } from "@dawa/core";
import { api } from "../api";
import { configureSpeech, engines } from "../voice/speech";

/* ---------- what the server told us ---------- */

const ConfigContext = createContext<{ config: ConfigView | null; reload: () => void }>({ config: null, reload: () => {} });

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigView | null>(null);
  const reload = () =>
    void api
      .config()
      .then((c) => {
        configureSpeech({ sarvam: c.speech.sarvam });
        setConfig(c);
      })
      .catch(() => setConfig(null));
  useEffect(reload, []);
  return <ConfigContext.Provider value={{ config, reload }}>{children}</ConfigContext.Provider>;
}

export const useConfig = () => useContext(ConfigContext);

/* ---------- the plan this browser recorded ---------- */

const MINE = "dawa.patient";

/** Remembers the plan last saved from this browser, so the person who recorded it can find its pages again. */
export function rememberPatient(id: string) {
  try {
    localStorage.setItem(MINE, id);
  } catch {
    // a private window: the links shown after saving still work
  }
}

export function rememberedPatient(): string | null {
  try {
    return localStorage.getItem(MINE);
  } catch {
    return null;
  }
}

/**
 * Whose phone and family pages the links lead to. Demo mode has a sample patient to show.
 * Live, there is none: it is the plan on the page that is open, or the one this browser
 * recorded, or nobody yet.
 */
export function usePatientLinks(): string | null {
  const { config } = useConfig();
  const { pathname } = useLocation();
  if (!config || config.demoMode) return "sample";
  return pathname.match(/^\/(?:phone|family)\/([^/]+)/)?.[1] ?? rememberedPatient();
}

/* ---------- icons ---------- */

const PATHS = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3",
  phone: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 15h2",
  call: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
  family: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  counter: "M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4",
  check: "M5 12.5 10 17.5 19.5 7",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2",
  alert: "M12 9v4m0 4h.01M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  send: "M4 12 20 4l-6 16-3-7-7-1Z",
  stop: "M7 7h10v10H7z",
  x: "M6 6l12 12M18 6 6 18",
  play: "M8 5v14l11-7Z",
  refresh: "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5",
} as const;

export function Icon({ name, size = 20, className = "" }: { name: keyof typeof PATHS; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/* ---------- page frame ---------- */

export function Brand() {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label="Dawa Li, home">
      <span className="grid size-9 place-items-center rounded-xl bg-teal text-white">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="7" width="20" height="10" rx="5" fill="currentColor" />
          <path d="M12 7v10" stroke="#0f6b62" strokeWidth="2" />
        </svg>
      </span>
      <span className="text-[1.15rem] leading-none font-[760] tracking-[-0.02em]">Dawa Li?</span>
    </Link>
  );
}

export function Shell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { pathname } = useLocation();
  const patient = usePatientLinks();
  const NAV: Array<{ to: string; label: string; match?: string }> = [
    { to: "/counter", label: "Counter" },
    ...(patient
      ? [
          { to: `/phone/${patient}`, label: "Phone", match: "/phone" },
          { to: `/family/${patient}`, label: "Family", match: "/family" },
        ]
      : []),
  ];
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/90 backdrop-blur">
        <div className={`mx-auto flex items-center justify-between gap-3 px-4 py-3 sm:px-6 ${wide ? "max-w-[76rem]" : "max-w-[64rem]"}`}>
          <Brand />
          <nav aria-label="Main" className="flex items-center gap-1">
            {NAV.map((n) => {
              const on = pathname.startsWith(n.match ?? n.to);
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-full px-3 py-2 text-[0.92rem] font-[600] transition-colors sm:px-4 ${on ? "bg-ink text-white" : "text-ink/70 hover:bg-ink/6 hover:text-ink"}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className={`mx-auto px-4 pt-6 pb-20 sm:px-6 sm:pt-9 ${wide ? "max-w-[76rem]" : "max-w-[64rem]"}`}>{children}</main>
    </div>
  );
}

/** Which speech and calling services are on. "Key not set" is a normal, working state. */
export function ServicePills() {
  const { config } = useConfig();
  if (!config) return null;
  const e = engines();
  const pill = (label: string, value: string, good: boolean) => (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.82rem] font-[560] ${good ? "border-teal/25 bg-teal-soft text-teal-deep" : "border-line bg-white text-muted"}`}>
      <span className={`size-1.5 rounded-full ${good ? "bg-teal" : "bg-muted/50"}`} />
      <span className="text-ink/60">{label}:</span> {value}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {pill("Listening", e.listen === "sarvam" ? "Sarvam" : e.listen === "browser" ? "browser speech" : "tap or type (use Chrome for voice)", e.listen !== "none")}
      {pill("Speaking", e.speak === "sarvam" ? "Sarvam" : e.speak === "browser" ? "browser voice" : "captions only", e.speak !== "none")}
      {pill("Calls", config.calls.sarvam ? "real phone, Sarvam" : "on-screen phone", true)}
      {!config.speech.sarvam ? pill("Sarvam speech", "key not set", false) : null}
      {!config.calls.sarvam ? pill("Sarvam calls", "key not set", false) : null}
    </div>
  );
}

/* ---------- small pieces ---------- */

export function Button({
  children,
  onClick,
  look = "primary",
  disabled,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  look?: "primary" | "dark" | "outline" | "ghost" | "danger";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  const looks = {
    primary: "bg-teal text-white hover:bg-teal-deep",
    dark: "bg-ink text-white hover:bg-ink/85",
    outline: "border border-ink/20 bg-white text-ink hover:border-ink/60",
    ghost: "text-ink/75 hover:bg-ink/6 hover:text-ink",
    danger: "bg-danger text-white hover:bg-danger/90",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[0.98rem] font-[640] transition-colors disabled:opacity-45 ${looks[look]} ${className}`}
    >
      {children}
    </button>
  );
}

/** A one-tap answer, for when a microphone is not available or not wanted. */
export function Chip({ children, onClick, active = false, className = "" }: { children: ReactNode; onClick?: () => void; active?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[0.95rem] font-[600] transition-colors ${
        active ? "border-teal bg-teal text-white" : "border-ink/15 bg-white text-ink hover:border-ink/50"
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** What the product says: the sentence in the listener's language, with English underneath. */
export function Said({ text, gloss, big = false, tone = "plain" }: { text: string; gloss?: string; big?: boolean; tone?: "plain" | "teal" }) {
  return (
    <div className={`animate-rise rounded-card px-5 py-4 ${tone === "teal" ? "bg-teal text-white" : "border border-line bg-white"}`}>
      <p className={`native font-[600] ${big ? "text-[clamp(1.3rem,1.05rem+1.1vw,1.75rem)]" : "text-[1.12rem]"}`}>{text}</p>
      {gloss && gloss !== text ? <p className={`mt-1.5 text-[0.9rem] ${tone === "teal" ? "text-white/75" : "text-muted"}`}>{gloss}</p> : null}
    </div>
  );
}

/* ---------- how a medicine is recognised, drawn ---------- */

/** A small picture of the mark: lines, a colour dot, rubber bands, a box. */
export function CueMark({ cue, slot, size = 64 }: { cue: Cue; slot?: Slot; size?: number }) {
  const n = Math.min(5, Math.max(1, Number(cue.value) || 1));
  const strip = (inner: ReactNode) => (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="6" y="14" width="52" height="36" rx="7" fill="#e9ecef" stroke="#c9ced6" strokeWidth="1.5" />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={16 + i * 10.7} cy={i % 2 ? 40 : 24} r="3.4" fill="#fff" stroke="#c9ced6" strokeWidth="1" opacity="0.9" />
      ))}
      {inner}
    </svg>
  );
  if (cue.kind === "lines")
    return strip(
      Array.from({ length: n }, (_, i) => (
        <rect key={i} x={32 - (n * 7) / 2 + i * 7 + 1.5} y="17" width="3.6" height="30" rx="1.8" fill="#15181c" />
      )),
    );
  if (cue.kind === "bands")
    return strip(
      Array.from({ length: n }, (_, i) => (
        <rect key={i} x="4" y={32 - (n * 8) / 2 + i * 8 + 1.5} width="56" height="4.4" rx="2.2" fill="#c2410c" opacity="0.9" />
      )),
    );
  if (cue.kind === "colour") {
    const fill = isColour(cue.value) ? COLOUR_HEX[cue.value] : "#888";
    return strip(<circle cx="32" cy="32" r="10.5" fill={fill} stroke={cue.value === "white" ? "#9aa1ab" : "#fff"} strokeWidth="2" />);
  }
  if (cue.kind === "box")
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <path d="M10 26h44v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z" fill="#e2f0ed" stroke="#0f6b62" strokeWidth="1.6" />
        <path d="M7 16h50v10H7z" fill="#0f6b62" />
        <text x="32" y="45" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0a4f48">
          {slot ? { morning: "AM", afternoon: "NOON", night: "PM" }[slot] : "BOX"}
        </text>
      </svg>
    );
  // look or purpose: a tablet
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="10" y="22" width="44" height="20" rx="10" fill={cue.kind === "purpose" ? "#e2f0ed" : "#fff"} stroke="#0f6b62" strokeWidth="1.8" />
      <path d="M32 22v20" stroke="#0f6b62" strokeWidth="1.8" />
    </svg>
  );
}

const SLOT_LABEL: Record<Slot, string> = { morning: "Morning", afternoon: "Afternoon", night: "Night" };
export const slotLabel = (s: Slot) => SLOT_LABEL[s];
const qtyLabel = (q: number) => (q === 0.5 ? "½" : q === 1.5 ? "1½" : String(q));

/** One medicine: its mark, what the call will call it, and when it is taken. */
export function MedicineCard({ med, pack, index, onRemove, footer }: { med: Omit<Medicine, "id">; pack: Pack; index?: number; onRemove?: () => void; footer?: ReactNode }) {
  const first = SLOTS.find((s) => med.doses[s] > 0);
  const name = pack.cue(med.cue, "name", first);
  const gloss = pack.code === "en" ? undefined : en.cue(med.cue, "name", first);
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <div className="flex items-start gap-3.5">
        <div className="shrink-0 rounded-xl bg-paper p-1.5">
          <CueMark cue={med.cue} slot={first} size={56} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="native text-[1.08rem] leading-snug font-[660] break-words">
            {index !== undefined ? <span className="mr-1.5 text-muted">{index + 1}.</span> : null}
            {name}
          </p>
          {gloss && gloss !== name ? <p className="text-[0.86rem] text-muted">{gloss}</p> : null}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {SLOTS.map((s) => (
              <span
                key={s}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-[620] ${med.doses[s] > 0 ? "bg-teal-soft text-teal-deep" : "bg-paper text-muted/60"}`}
              >
                {SLOT_LABEL[s]} <span className="text-[0.92rem] font-[760]">{med.doses[s] > 0 ? qtyLabel(med.doses[s]) : "0"}</span>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[0.86rem] text-muted">
            {med.food === "after" ? "After food" : med.food === "before" ? "Before food" : "Any time around food"} · {med.days} days
          </p>
        </div>
        {onRemove ? (
          <button type="button" onClick={onRemove} aria-label="Remove this medicine" className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
            <Icon name="x" size={17} />
          </button>
        ) : null}
      </div>
      {footer}
    </div>
  );
}

export const packOf = (code: string | undefined) => getPack(code);

/** A round microphone button that shows whether the page is speaking, listening or idle. */
/**
 * `meter` is a bar that shows how loud the microphone is while the page listens. The page
 * moves it itself (its width, many times a second), so nothing is drawn again for each reading.
 */
export function MicButton({
  state,
  onClick,
  disabled,
  label,
  meter,
}: {
  state: "idle" | "speaking" | "listening" | "busy";
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  meter?: Ref<HTMLSpanElement>;
}) {
  const text = label ?? { idle: "Tap to speak", speaking: "Speaking…", listening: "Listening… tap to stop", busy: "One moment…" }[state];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || state === "busy"}
      aria-label={text}
      className={`inline-flex min-h-14 items-center gap-3 rounded-full pr-6 pl-2 text-[1rem] font-[660] transition-colors disabled:opacity-50 ${
        state === "listening" ? "bg-danger text-white" : state === "speaking" ? "bg-ink text-white" : "bg-teal text-white hover:bg-teal-deep"
      }`}
    >
      <span className={`grid size-11 place-items-center rounded-full bg-white/18 ${state === "listening" ? "animate-listen" : ""}`}>
        <Icon name={state === "listening" ? "stop" : "mic"} size={21} />
      </span>
      <span className="grid gap-1.5 text-left">
        {text}
        {meter && state === "listening" ? (
          <span className="block h-1 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
            <span ref={meter} className="block h-full origin-left rounded-full bg-white transition-transform duration-100" style={{ transform: "scaleX(0)" }} />
          </span>
        ) : null}
      </span>
    </button>
  );
}
