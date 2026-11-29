import { motion } from "framer-motion";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { Link, useLocation } from "react-router-dom";
import { COLOUR_HEX, LANGUAGES, SLOTS, getPack, isColour, type ConfigView, type Cue, type LangCode, type Medicine, type Pack, type Slot } from "@dawa/core";
import { api } from "../api";
import { WORDS } from "../words";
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

/* ---------- one language for the whole app ---------- */

/**
 * What the family calls the patient. Written in each language a call can be in, because the
 * name is spoken inside a call sentence: "Papa ko subah ki dawa de dijiye."
 */
export const PATIENT_LABELS: Array<Record<LangCode, string>> = [
  { hi: "पापा", en: "Papa" },
  { hi: "माँ", en: "Maa" },
  { hi: "दादा", en: "Dada" },
  { hi: "दादी", en: "Dadi" },
  { hi: "नाना", en: "Nana" },
  { hi: "नानी", en: "Nani" },
];

const LANGUAGE = "dawa.language";
/** The language the app opens in until somebody chooses one. English: every visitor can read it. */
const OPENS_IN: LangCode = "en";

function rememberedLanguage(): LangCode {
  try {
    const stored = localStorage.getItem(LANGUAGE);
    return LANGUAGES.find((code) => code === stored) ?? OPENS_IN;
  } catch {
    return OPENS_IN;
  }
}

const LanguageContext = createContext<{ lang: LangCode; setLang: (code: LangCode) => void }>({ lang: OPENS_IN, setLang: () => {} });

/** Holds the one language the app is shown in, and remembers the choice in this browser. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(rememberedLanguage);
  // The page says which language it is in: a screen reader reads it with the right voice, and the browser picks the right letters.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (code: LangCode) => {
    setLangState(code);
    try {
      localStorage.setItem(LANGUAGE, code);
    } catch {
      // a private window: the choice lasts until the page is closed
    }
  };
  return <LanguageContext.Provider value={{ lang, setLang }}>{children}</LanguageContext.Provider>;
}

/**
 * The language of the app, chosen with the one switch at the top right of every page. The
 * whole site follows it: every sentence the product says, and every label, button and hint
 * on the screen (`t`, from words.tsx). Nothing is shown in two languages at once.
 * It is not the patient's language: a call is spoken in that, whatever this is set to.
 */
export function useLanguage() {
  const { lang, setLang } = useContext(LanguageContext);
  /** The patient's name in the app's language. It is stored as it is said on the calls. */
  const labelOf = (stored: string) => PATIENT_LABELS.find((label) => LANGUAGES.some((code) => label[code] === stored))?.[lang] ?? stored;
  return {
    lang,
    setLang,
    /** Every sentence and word of the app's language. */
    pack: getPack(lang),
    /** Every label, button and hint on the screen, in the app's language. */
    t: WORDS[lang],
    labelOf,
    /** A language's name: "Hindi" when the app is in English, "हिन्दी" when it is in Hindi. */
    nameOf: (code: LangCode) => (lang === "en" ? getPack(code).name : getPack(code).nativeName),
    /**
     * A sentence the server sent in the patient's language (`text`) with its English meaning
     * (`gloss`), in the app's language. `patient` is the patient's name as stored: the English
     * meaning carries it as written, so it is put into English too.
     */
    shown: (text: string, gloss?: string, patient?: string) => {
      if (lang !== "en" || !gloss) return text;
      return patient ? gloss.split(patient).join(labelOf(patient)) : gloss;
    },
  };
}

/** The language switch, the only one, in the header. Each language is named in its own script, so its readers can find it. */
export function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  const pill = useId();
  return (
    <div role="group" aria-label={t.languageGroup} className="inline-flex shrink-0 rounded-full border border-ink/15 bg-white p-1">
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={`native relative min-h-9 rounded-full px-3.5 text-[0.9rem] font-[640] transition-colors ${lang === code ? "text-white" : "text-ink/70 hover:text-ink"}`}
        >
          {/* the pill slides from one language to the other */}
          {lang === code ? <motion.span layoutId={pill} aria-hidden="true" className="absolute inset-0 rounded-full bg-teal" transition={{ type: "spring", stiffness: 480, damping: 38 }} /> : null}
          <span className="relative">{getPack(code).nativeName}</span>
        </button>
      ))}
    </div>
  );
}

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
  // The patient whose page is open stays the menu's patient: from the phone page of a plan
  // recorded with one's own number, "Family" must not jump to the sample patient.
  const open = pathname.match(/^\/(?:phone|family)\/([^/]+)/)?.[1];
  if (!config || config.demoMode) return open ?? "sample";
  return open ?? rememberedPatient();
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
  const { t } = useLanguage();
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label={t.brand}>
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

/**
 * How wide a page may be: 92rem, which leaves a laptop's screen almost no empty room at the
 * sides. Every page and the header share it, so the name and the menu stay where they are
 * from page to page.
 */
const FRAME = "mx-auto max-w-[92rem] px-4 sm:px-6 lg:px-8";

/** The frame every page stands in: the header, and the page under it. */
export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const patient = usePatientLinks();
  const { t } = useLanguage();
  const NAV: Array<{ to: string; label: string; match?: string }> = [
    { to: "/counter", label: t.nav.pharmacy },
    ...(patient
      ? [
          { to: `/phone/${patient}`, label: t.nav.phone, match: "/phone" },
          { to: `/family/${patient}`, label: t.nav.family, match: "/family" },
        ]
      : []),
  ];
  return (
    <div className="min-h-dvh">
      {/* On a phone the header takes two rows, so it scrolls away with the page instead of staying on top. */}
      <header className="z-30 border-b border-line/70 bg-paper/90 backdrop-blur sm:sticky sm:top-0">
        <div className={`${FRAME} flex flex-wrap items-center gap-x-3 gap-y-2 py-3`}>
          <Brand />
          {/* The links come second for the keyboard and on a wide screen. On a phone they drop to a row of their own. */}
          <nav aria-label="Main" className="order-last flex w-full items-center gap-1 sm:order-none sm:ml-auto sm:w-auto">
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
          <div className="ml-auto sm:ml-1">
            <LanguageSwitch />
          </div>
        </div>
      </header>
      {/* Each page eases in. The movement is small and ends still, so nothing that sticks to the screen is thrown off. */}
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className={`${FRAME} pt-6 pb-20 sm:pt-9`}
      >
        {children}
      </motion.main>
    </div>
  );
}

/** Which speech and calling services are on. "Key not set" is a normal, working state. */
export function ServicePills() {
  const { config } = useConfig();
  const { t } = useLanguage();
  const w = t.services;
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
      {pill(w.listening, e.listen === "sarvam" ? w.sarvam : e.listen === "browser" ? w.browserListening : w.noListening, e.listen !== "none")}
      {pill(w.speaking, e.speak === "sarvam" ? w.sarvam : e.speak === "browser" ? w.browserVoice : w.captions, e.speak !== "none")}
      {pill(w.calls, config.calls.sarvam ? w.realPhone : w.screenPhone, true)}
      {!config.speech.sarvam ? pill(w.sarvamSpeech, w.keyNotSet, false) : null}
      {!config.calls.sarvam ? pill(w.sarvamCalls, w.keyNotSet, false) : null}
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

/* ---------- a question asked in the page ---------- */

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  /** The button that goes ahead, named for what it does: "Reset demo", not "OK". */
  confirm: string;
  cancel?: string;
  /** Going ahead loses something. The button turns red and Cancel is the one in focus. */
  danger?: boolean;
}

export interface AnswerOptions {
  title: string;
  body?: ReactNode;
  /** What the box is for. */
  label: string;
  confirm: string;
  cancel?: string;
  /** A PIN or a password: the letters are hidden. */
  secret?: boolean;
  /** A number: a phone shows its number keys. */
  numeric?: boolean;
  /** Checks the answer. Gives back what is wrong with it, or null when it will do. */
  check?: (value: string) => Promise<string | null>;
}

type Asked = (({ kind: "confirm" } & ConfirmOptions) | ({ kind: "answer" } & AnswerOptions)) & { done: (value: string | boolean | null) => void };

/**
 * Asks a question in the page, in place of the browser's own confirm() and prompt() boxes.
 * Render `element` once on the page; `confirm` and `ask` then wait for the person's answer.
 * Closing it any other way (Escape, a click outside, leaving the page) counts as Cancel.
 */
export function useDialog() {
  const [asked, setAsked] = useState<Asked | null>(null);
  const open = useRef<Asked | null>(null);
  const count = useRef(0);
  const show = (next: Asked | null) => {
    open.current = next;
    setAsked(next);
  };
  const answer = (value: string | boolean | null) => {
    const current = open.current;
    show(null);
    current?.done(value);
  };
  // A question still open when the page goes away has been cancelled.
  useEffect(() => () => open.current?.done(null), []);

  const put = <T,>(kind: Asked["kind"], options: ConfirmOptions | AnswerOptions, read: (value: string | boolean | null) => T) =>
    new Promise<T>((resolve) => {
      open.current?.done(null); // one question at a time: a new one cancels the one before it
      count.current++;
      show({ kind, ...options, done: (value) => resolve(read(value)) } as Asked);
    });

  return {
    element: asked ? <Dialog key={count.current} asked={asked} onAnswer={answer} /> : null,
    /** True when the person chose to go ahead. */
    confirm: (options: ConfirmOptions) => put("confirm", options, (value) => value === true),
    /** What the person typed, or null when they cancelled. */
    ask: (options: AnswerOptions) => put("answer", options, (value) => (typeof value === "string" ? value : null)),
  };
}

function Dialog({ asked, onAnswer }: { asked: Asked; onAnswer: (value: string | boolean | null) => void }) {
  const { t } = useLanguage();
  const box = useRef<HTMLDialogElement>(null);
  /** True when the mouse went down on the dimmed page, not inside the box and then dragged out. */
  const pressedOutside = useRef(false);
  const id = useId();
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // The browser's own modal dialog: it keeps the keyboard inside, closes on Escape and hands
  // the focus back to the button that opened it.
  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-first]")?.focus();
    // The page behind must not scroll. Keep its width, so nothing jumps when the scrollbar goes.
    const root = document.documentElement;
    const before = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = before.overflow;
      root.style.paddingRight = before.paddingRight;
      if (dialog.open) dialog.close();
    };
  }, []);

  const cancel = () => {
    if (!checking) onAnswer(null);
  };

  async function goAhead(event: FormEvent) {
    event.preventDefault();
    if (checking) return;
    if (asked.kind === "confirm") return onAnswer(true);
    const text = value.trim();
    if (!text) return;
    if (asked.check) {
      setChecking(true);
      const problem = await asked.check(text);
      setChecking(false);
      if (problem) return setWrong(problem);
    }
    onAnswer(text);
  }

  const danger = asked.kind === "confirm" && asked.danger;
  return (
    <dialog
      ref={box}
      role={asked.kind === "confirm" ? "alertdialog" : undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={asked.body ? `${id}-body` : undefined}
      // Escape
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // a click on the dimmed page around the box
      onMouseDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget) cancel();
      }}
      className="animate-rise m-auto w-[min(27rem,calc(100vw-2rem))] max-w-none rounded-card border border-line bg-white p-0 text-ink shadow-[0_24px_60px_-20px_rgba(21,24,28,0.55)] backdrop:bg-ink/45"
    >
      <form onSubmit={goAhead} className="px-6 pt-5 pb-5">
        <h2 id={`${id}-title`} className="text-[1.22rem] leading-snug font-[720] tracking-[-0.01em]">
          {asked.title}
        </h2>
        {asked.body ? (
          <p id={`${id}-body`} className="mt-2 text-[0.97rem] leading-relaxed text-muted">
            {asked.body}
          </p>
        ) : null}

        {asked.kind === "answer" ? (
          <div className="mt-4">
            <label htmlFor={`${id}-answer`} className="block text-[0.9rem] font-[660]">
              {asked.label}
            </label>
            <input
              id={`${id}-answer`}
              data-first
              type={asked.secret ? "password" : "text"}
              inputMode={asked.numeric ? "numeric" : undefined}
              autoComplete="off"
              value={value}
              aria-invalid={wrong ? true : undefined}
              aria-describedby={wrong ? `${id}-wrong` : undefined}
              onChange={(event) => {
                setValue(event.target.value);
                setWrong(null);
              }}
              className={`mt-1.5 min-h-12 w-full rounded-full border bg-white px-5 text-[1.05rem] ${asked.secret ? "tracking-[0.2em]" : ""} ${wrong ? "border-danger" : "border-ink/20"}`}
            />
            {wrong ? (
              <p id={`${id}-wrong`} role="alert" className="mt-2 text-[0.92rem] font-[620] text-danger">
                {wrong}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-first={danger ? true : undefined}
            onClick={cancel}
            disabled={checking}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-ink/20 bg-white px-5 text-[0.98rem] font-[640] text-ink transition-colors hover:border-ink/60 disabled:opacity-45"
          >
            {asked.cancel ?? t.cancel}
          </button>
          <button
            type="submit"
            data-first={asked.kind === "confirm" && !danger ? true : undefined}
            disabled={checking || (asked.kind === "answer" && !value.trim())}
            className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-[0.98rem] font-[640] text-white transition-colors disabled:opacity-45 ${danger ? "bg-danger hover:bg-danger/90" : "bg-teal hover:bg-teal-deep"}`}
          >
            {checking ? t.checking : asked.confirm}
          </button>
        </div>
      </form>
    </dialog>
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

/** A sentence the product says, in the app's language. */
export function Said({ text, big = false, tone = "plain" }: { text: string; big?: boolean; tone?: "plain" | "teal" }) {
  return (
    <div className={`animate-rise rounded-card px-5 py-4 ${tone === "teal" ? "bg-teal text-white" : "border border-line bg-white"}`}>
      <p className={`native font-[600] ${big ? "text-[clamp(1.3rem,1.05rem+1.1vw,1.75rem)]" : "text-[1.12rem]"}`}>{text}</p>
    </div>
  );
}

/* ---------- how a medicine is recognised, drawn ---------- */

/** A small picture of the mark: lines, a colour dot, rubber bands, a box. */
export function CueMark({ cue, slot, size = 64 }: { cue: Cue; slot?: Slot; size?: number }) {
  const { t } = useLanguage();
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
          {t.box[slot ?? "none"]}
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

/** One medicine: its mark, its name in the language of `pack`, and when it is taken. */
export function MedicineCard({ med, pack, index, onRemove, footer }: { med: Omit<Medicine, "id">; pack: Pack; index?: number; onRemove?: () => void; footer?: ReactNode }) {
  const { t } = useLanguage();
  const first = SLOTS.find((s) => med.doses[s] > 0);
  const name = pack.cue(med.cue, "name", first);
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <div className="flex items-start gap-3.5">
        <div className="shrink-0 rounded-xl bg-paper p-1.5">
          <CueMark cue={med.cue} slot={first} size={56} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="native text-[1.08rem] leading-snug font-[660] break-words">
            {index !== undefined ? <span className="mr-1.5 text-muted">{index + 1}.</span> : null}
            <span className="inline-block first-letter:uppercase">{name}</span>
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {SLOTS.map((s) => (
              <span
                key={s}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-[620] ${med.doses[s] > 0 ? "bg-teal-soft text-teal-deep" : "bg-paper text-muted/60"}`}
              >
                {t.slot[s]} <span className="text-[0.92rem] font-[760]">{med.doses[s] > 0 ? t.amount(med.doses[s]) : "0"}</span>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[0.86rem] text-muted">
            {t.food[med.food]} · {t.days(med.days)}
          </p>
        </div>
        {onRemove ? (
          <button type="button" onClick={onRemove} aria-label={t.removeMedicine} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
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
  const { t } = useLanguage();
  const text = label ?? t.mic[state];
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
