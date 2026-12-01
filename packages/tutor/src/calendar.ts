/**
 * Date du jour au Québec, pour le prof : savoir quel jour on est, l'année scolaire
 * en cours et combien de jours il reste avant un examen. Le ministère ne donne pas
 * de calendrier mois par mois : la date ne dit jamais où la classe est rendue.
 */

export const QUEBEC_TIME_ZONE = "America/Toronto";

/** Date civile (AAAA-MM-JJ) dans le fuseau du Québec. */
export function quebecDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: QUEBEC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Heure au Québec, notation québécoise (« 16 h 05 »). */
export function quebecTime(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: QUEBEC_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${Number(get("hour"))} h ${get("minute")}`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Vrai si la chaîne est une date civile valide (AAAA-MM-JJ). */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (m === null) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function toUtcDay(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (m === null) throw new Error(`Date invalide : ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
}

/** Nombre de jours civils de `from` à `to` (négatif si `to` est passé). */
export function daysBetween(from: string, to: string): number {
  return toUtcDay(to) - toUtcDay(from);
}

/** Ajoute des jours à une date civile. */
export function addDays(iso: string, days: number): string {
  return new Date((toUtcDay(iso) + days) * 86_400_000).toISOString().slice(0, 10);
}

const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** « mardi 1er décembre 2026 ». */
export function formatDateFr(iso: string): string {
  const m = ISO_DATE.exec(iso);
  if (m === null) throw new Error(`Date invalide : ${iso}`);
  const day = Number(m[3]);
  const weekday = WEEKDAYS[new Date(toUtcDay(iso) * 86_400_000).getUTCDay()];
  return `${weekday} ${day === 1 ? "1er" : day} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** « aujourd'hui », « demain », « dans 6 jours », « il y a 2 jours ». */
export function formatDaysFromNow(days: number): string {
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "demain";
  if (days === -1) return "hier";
  return days > 0 ? `dans ${days} jours` : `il y a ${-days} jours`;
}

/**
 * Année scolaire du Québec d'une date (« 2026-2027 ») : de juillet à juin.
 * Sert seulement à nommer l'année ; le niveau de l'enfant vient de son profil.
 */
export function schoolYearOf(iso: string): string {
  const m = ISO_DATE.exec(iso);
  if (m === null) throw new Error(`Date invalide : ${iso}`);
  const year = Number(m[1]);
  return Number(m[2]) >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}
