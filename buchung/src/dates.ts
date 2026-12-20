const BERLIN = "Europe/Berlin";

type BerlinParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

function berlinPartsAtUnix(unixSeconds: number): BerlinParts {
  const d = new Date(unixSeconds * 1000);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: BERLIN,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(d).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const hour = parts.hour === "24" ? 0 : Number(parts.hour);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
  };
}

function compareBerlin(a: BerlinParts, b: BerlinParts): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  if (a.day !== b.day) return a.day - b.day;
  if (a.hour !== b.hour) return a.hour - b.hour;
  return a.minute - b.minute;
}

/**
 * Maps a calendar date (YYYY-MM-DD) and clock time in Europe/Berlin to Unix seconds (UTC).
 */
export function berlinLocalToUnixSeconds(
  dateYmd: string,
  hours: number,
  minutes: number,
): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd);
  if (!m) throw new Error(`Ungültiges Datum: ${dateYmd}`);
  const target: BerlinParts = {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: hours,
    minute: minutes,
  };

  const utcMidnight = Date.UTC(target.year, target.month - 1, target.day);
  let lo = Math.floor((utcMidnight - 36 * 3600 * 1000) / 1000);
  let hi = Math.floor((utcMidnight + 36 * 3600 * 1000) / 1000);

  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const cmp = compareBerlin(berlinPartsAtUnix(mid), target);
    if (cmp < 0) lo = mid + 1;
    else hi = mid;
  }

  if (compareBerlin(berlinPartsAtUnix(lo), target) !== 0) {
    throw new Error(`Zeit nicht gefunden für ${dateYmd} ${hours}:${minutes} ${BERLIN}`);
  }
  return lo;
}

export function parseHm(hm: string): { hours: number; minutes: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) throw new Error(`Ungültige Uhrzeit: ${hm}`);
  return { hours: Number(m[1]), minutes: Number(m[2]) };
}

export function bookingUnixRange(
  arrivalDate: string,
  departureDate: string,
  checkInHm = "15:00",
  checkOutHm = "11:00",
): { startsAt: number; endsAt: number } {
  const cin = parseHm(checkInHm);
  const cout = parseHm(checkOutHm);
  const startsAt = berlinLocalToUnixSeconds(arrivalDate, cin.hours, cin.minutes);
  const endsAt = berlinLocalToUnixSeconds(departureDate, cout.hours, cout.minutes);
  if (endsAt <= startsAt) {
    throw new Error("Abreise muss nach der Anreise liegen.");
  }
  return { startsAt, endsAt };
}

export function formatDateDE(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}.${m}.${y}`;
}

export function formatBerlinDateTime(unixSeconds: number): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: BERLIN,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(unixSeconds * 1000);
}

/** e.g. ``17:15 – 17:20 Uhr`` (Europe/Berlin, same calendar day). */
export function formatBerlinTimeRange(startUnix: number, endUnix: number): string {
  const fmt = new Intl.DateTimeFormat("de-DE", {
    timeZone: BERLIN,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const start = fmt.format(startUnix * 1000);
  const end = fmt.format(endUnix * 1000);
  return `${start} – ${end} Uhr`;
}

export function todayYmdBerlin(now = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: BERLIN,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(now);
}