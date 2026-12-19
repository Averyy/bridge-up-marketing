type TranslationFn = (key: string) => string;

const ZONE = "America/Toronto";
const LOCALES: Record<string, string> = { en: "en-US", fr: "fr-CA", es: "es-MX" };
const DATE = { month: "short", day: "numeric" } as const;
const TIME = { hour: "numeric", minute: "2-digit" } as const;

const formats = new Map<string, Intl.DateTimeFormat>();

function write(date: Date, locale: string, options: Intl.DateTimeFormatOptions): string {
  const key = locale + JSON.stringify(options);
  const format = formats.get(key) ?? new Intl.DateTimeFormat(LOCALES[locale] ?? locale, { timeZone: ZONE, ...options });
  formats.set(key, format);
  return format.format(date);
}

const clock = (date: Date) => write(date, "en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function dayNumber(date: Date): number {
  const [month, day, year] = write(date, "en", { year: "numeric", month: "numeric", day: "numeric" }).split("/").map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}

export function formatTime(date: Date, locale: string): string {
  const text = write(date, locale, TIME);
  return locale === "en" ? text.replace(/\s/g, "").toLowerCase() : text;
}

export function formatLastUpdated(isoString: string, locale: string, now = new Date()): string {
  const date = new Date(isoString);
  if (dayNumber(date) === dayNumber(now)) return formatTime(date, locale);
  return locale === "en" ? `${write(date, locale, DATE)} ${formatTime(date, locale)}` : write(date, locale, { ...DATE, ...TIME });
}

export function formatClosureRange(t: TranslationFn, locale: string, startIso: string, endIso: string | null, now = new Date()): string {
  const dayName = (date: Date) => {
    const away = dayNumber(date) - dayNumber(now);
    return away === 0 ? t("today") : away === 1 ? t("tomorrow") : write(date, locale, { weekday: "short", ...DATE });
  };
  const start = new Date(startIso);
  if (!endIso) return `${dayName(start)} ${formatTime(start, locale)}`;
  const end = new Date(endIso);
  const sameDay = dayNumber(start) === dayNumber(end);
  if (clock(start) === "00:00" && clock(end) === "23:59") return `${dayName(start)}${sameDay ? "" : ` – ${dayName(end)}`} (${t("allDay")})`;
  return `${dayName(start)} ${formatTime(start, locale)} – ${sameDay ? "" : `${dayName(end)} `}${formatTime(end, locale)}`;
}
