import { loadData, saveData } from "./storage";
import { dwellMinutes, splitReportAt, workedMinutes, type Trip } from "./trips";

/** Настройки заработка: ставка, надбавки, пороги и нормы часов. */
export type EarningsSettings = {
  hourlyRate: number; // часовая тарифная ставка, ₽/ч
  nightPercent: number; // надбавка за ночные часы (00:00–06:00), %
  singleLocoPercent: number; // отдельная надбавка за одиночный локомотив, % (часы и так оплачиваются по ставке)
  hazardPercent: number; // надбавка за вредность, %
  extendedPercent: number; // надбавка за удлинённый участок обслуживания, %
  heavyPercent: number; // надбавка за тяжеловесный и длинносоставный поезд, %
  heavyWeight: number; // порог тяжеловесного поезда, т
  longLength: number; // порог длинносоставного поезда, усл. ваг.
  monthlyNorm: number; // норма часов в месяц по умолчанию, ч
  norms: Record<string, number>; // уточнённые нормы по месяцам: YYYY-MM → часы
};

/** Значения по умолчанию — как в расчётном листке (ноябрь 2026, Московская дорога). */
export const DEFAULT_EARNINGS: EarningsSettings = {
  hourlyRate: 291.61,
  nightPercent: 40,
  singleLocoPercent: 0,
  hazardPercent: 0,
  extendedPercent: 10,
  heavyPercent: 10,
  heavyWeight: 6000,
  longLength: 71,
  monthlyNorm: 160,
  norms: {},
};

const KEY = "earnings";
export const MAX_TRAIN_HOURS = 12; // часы поездной работы в смене; остальное — следование пассажиром

function nonNegative(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function readNorms(value: unknown): Record<string, number> {
  const src = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out: Record<string, number> = {};
  for (const key of Object.keys(src)) {
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    const n = src[key];
    if (typeof n === "number" && Number.isFinite(n) && n > 0) out[key] = n;
  }
  return out;
}

export function loadEarnings(): EarningsSettings {
  const raw = loadData<Partial<EarningsSettings> & { extendedLength?: unknown }>(KEY, {});
  const pick = (k: keyof EarningsSettings) => nonNegative(raw[k], DEFAULT_EARNINGS[k] as number);
  return {
    hourlyRate: pick("hourlyRate"),
    nightPercent: pick("nightPercent"),
    singleLocoPercent: pick("singleLocoPercent"),
    hazardPercent: pick("hazardPercent"),
    extendedPercent: pick("extendedPercent"),
    heavyPercent: pick("heavyPercent"),
    heavyWeight: pick("heavyWeight"),
    longLength: nonNegative(raw.longLength ?? raw.extendedLength, DEFAULT_EARNINGS.longLength),
    monthlyNorm: pick("monthlyNorm"),
    norms: readNorms(raw.norms),
  };
}

export function saveEarnings(settings: EarningsSettings): boolean {
  return saveData(KEY, settings);
}

/** Число из строки «6200,5» или «6200.5». Пустая строка — 0. */
export function parseNum(value: string): number {
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function formatMoney(value: number): string {
  const n = Math.round(value);
  return `${moneyFormat.format(n)} ₽`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const moneyFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

/** Минуты в окне 00:00–06:00 внутри интервала [start, end]. */
function nightMinutes(start: Date, end: Date): number {
  let total = 0;
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (day.getTime() <= last.getTime()) {
    const from = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0);
    const to = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 6, 0);
    const a = Math.max(start.getTime(), from.getTime());
    const b = Math.min(end.getTime(), to.getTime());
    if (b > a) total += (b - a) / 60000;
    day.setTime(day.getTime() + DAY_MS);
  }
  return total;
}

export type TripEarnings = {
  minutes: number; // всего минут смены: поездные + пассажирские
  trainMinutes: number; // поездные минуты (не больше 12 часов)
  passengerMinutes: number; // следование пассажиром: остаток свыше 12 ч + время из раздела «Сдача»
  nightMinutes: number; // ночные минуты среди поездных
  singleLoco: boolean;
  heavy: boolean; // тяжеловесный или длинносоставный поезд
  extended: boolean; // удлинённый участок обслуживания
  base: number; // оплата по ставке за все часы
  night: number;
  singleLocoPay: number;
  hazard: number;
  extendedPay: number;
  heavyPay: number;
  total: number;
};

/** Заработок за одну поездку (смену). null — если не заполнено время работы. */
export function tripEarnings(trip: Trip, settings: EarningsSettings): TripEarnings | null {
  const minutes = workedMinutes(trip);
  if (minutes === null || minutes <= 0) return null;
  const rate = settings.hourlyRate;
  const trainMinutes = Math.min(minutes, MAX_TRAIN_HOURS * 60);
  // Время смены сверх 12 ч плюс отдельно указанное следование пассажиром.
  const passengerLeg = dwellMinutes(trip.surrender.passenger.departTime, trip.surrender.passenger.arriveTime) ?? 0;
  const passengerMinutes = minutes - trainMinutes + passengerLeg;
  const totalMinutes = trainMinutes + passengerMinutes;
  const trainHours = trainMinutes / 60;
  const passengerHours = passengerMinutes / 60;

  // Ночные часы: интервал от явки до сдачи. Если даты сдачи нет — от явки плюс отработанные минуты.
  const start = new Date(trip.start.reportAt);
  let nightMin = 0;
  if (!Number.isNaN(start.getTime())) {
    const endRaw = new Date(trip.surrender.handoverAt);
    let end =
      Number.isNaN(endRaw.getTime()) || endRaw.getTime() <= start.getTime()
        ? new Date(start.getTime() + minutes * 60000)
        : endRaw;
    // Учитываем только фактически отработанное время смены.
    if (end.getTime() - start.getTime() > minutes * 60000) end = new Date(start.getTime() + minutes * 60000);
    nightMin = Math.min(nightMinutes(start, end), trainMinutes);
  }

  const weight = parseNum(trip.work.trainWeight);
  const length = parseNum(trip.work.trainLength);
  const singleLoco = weight === 0 && length === 0;
  const heavy = (weight > 0 && weight >= settings.heavyWeight) || (length > 0 && length >= settings.longLength);
  const extended = trip.work.extendedSection;

  const base = rate * (trainHours + passengerHours);
  const night = rate * (settings.nightPercent / 100) * (nightMin / 60);
  const singleLocoPay = singleLoco ? rate * (settings.singleLocoPercent / 100) * trainHours : 0;
  const hazard = rate * (settings.hazardPercent / 100) * trainHours;
  const extendedPay = extended ? rate * (settings.extendedPercent / 100) * trainHours : 0;
  const heavyPay = heavy ? rate * (settings.heavyPercent / 100) * trainHours : 0;

  return {
    minutes: totalMinutes,
    trainMinutes,
    passengerMinutes,
    nightMinutes: nightMin,
    singleLoco,
    heavy,
    extended,
    base,
    night,
    singleLocoPay,
    hazard,
    extendedPay,
    heavyPay,
    total: base + night + singleLocoPay + hazard + extendedPay + heavyPay,
  };
}

export type EarningsStats = {
  shifts: number;
  minutes: number;
  trainMinutes: number;
  passengerMinutes: number;
  nightMinutes: number;
  base: number;
  night: number;
  singleLocoPay: number;
  hazard: number;
  extendedPay: number;
  heavyPay: number;
  total: number;
};

function emptyStats(): EarningsStats {
  return {
    shifts: 0,
    minutes: 0,
    trainMinutes: 0,
    passengerMinutes: 0,
    nightMinutes: 0,
    base: 0,
    night: 0,
    singleLocoPay: 0,
    hazard: 0,
    extendedPay: 0,
    heavyPay: 0,
    total: 0,
  };
}

/** Статистика за период по дате явки: from и to — YYYY-MM-DD, включительно. */
export function periodStats(trips: Trip[], settings: EarningsSettings, from?: string, to?: string): EarningsStats {
  const stats = emptyStats();
  for (const trip of trips) {
    const date = splitReportAt(trip.start.reportAt).date;
    if (!date) continue;
    if (from && date < from) continue;
    if (to && date > to) continue;
    const e = tripEarnings(trip, settings);
    if (!e) continue;
    stats.shifts += 1;
    stats.minutes += e.minutes;
    stats.trainMinutes += e.trainMinutes;
    stats.passengerMinutes += e.passengerMinutes;
    stats.nightMinutes += e.nightMinutes;
    stats.base += e.base;
    stats.night += e.night;
    stats.singleLocoPay += e.singleLocoPay;
    stats.hazard += e.hazard;
    stats.extendedPay += e.extendedPay;
    stats.heavyPay += e.heavyPay;
    stats.total += e.total;
  }
  return stats;
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function monthRange(year: number, month: number): { from: string; to: string } {
  const key = monthKey(year, month);
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(year, month + 1, 0).getDate();
  return { from: `${key}-01`, to: `${key}-${pad(lastDay)}` };
}

/** Норма часов на месяц: своя для месяца или общая по умолчанию. */
export function normForMonth(settings: EarningsSettings, year: number, month: number): number {
  return settings.norms[monthKey(year, month)] ?? settings.monthlyNorm;
}

/** Задать норму часов на месяц. Ноль или пустое значение возвращает норму по умолчанию. */
export function withMonthNorm(
  settings: EarningsSettings,
  year: number,
  month: number,
  hours: number,
): EarningsSettings {
  const norms = { ...settings.norms };
  const key = monthKey(year, month);
  if (Number.isFinite(hours) && hours > 0) norms[key] = hours;
  else delete norms[key];
  return { ...settings, norms };
}
