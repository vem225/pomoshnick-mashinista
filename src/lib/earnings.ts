import { loadData, saveData } from "./storage";
import { dwellMinutes, pairDuration, splitReportAt, workedMinutes, type Trip } from "./trips";
import type { ManualShift, PassengerLeg } from "./manualShifts";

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
  const stored = loadData<unknown>(KEY, {});
  const raw = (stored && typeof stored === "object" ? stored : {}) as Partial<EarningsSettings> & {
    extendedLength?: unknown;
  };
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

/** Часть заработка за один календарный день. Нужна, чтобы ночная смена делилась между месяцами. */
export type EarningsPart = {
  date: string; // YYYY-MM-DD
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

type DaySlice = {
  minutes: number;
  trainMinutes: number;
  passengerMinutes: number;
  nightMinutes: number;
};

type PayFlags = { singleLoco: boolean; heavy: boolean; extended: boolean };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function todayKey(): string {
  return localDateKey(new Date());
}

/** Дата и время из «YYYY-MM-DD» и «HH:MM» в местном времени. */
function makeDate(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const d = new Date(`${date}T${time}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function emptySlice(): DaySlice {
  return { minutes: 0, trainMinutes: 0, passengerMinutes: 0, nightMinutes: 0 };
}

/** Добавить отрезок смены в разбивку по календарным дням. */
function addInterval(map: Map<string, DaySlice>, start: Date, end: Date, train: boolean): void {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return;
  let cursor = start.getTime();
  const endMs = end.getTime();
  while (cursor < endMs) {
    const d = new Date(cursor);
    const nextDay = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const segEnd = Math.min(endMs, nextDay);
    const key = localDateKey(d);
    const t = map.get(key) ?? emptySlice();
    const minutes = (segEnd - cursor) / 60000;
    t.minutes += minutes;
    if (train) {
      t.trainMinutes += minutes;
      t.nightMinutes += nightMinutes(new Date(cursor), new Date(segEnd));
    } else {
      t.passengerMinutes += minutes;
    }
    map.set(key, t);
    cursor = segEnd;
  }
}

function addMinutesOnDate(map: Map<string, DaySlice>, date: string, minutes: number, trainMinutes: number): void {
  if (minutes <= 0) return;
  const key = date || todayKey();
  const t = map.get(key) ?? emptySlice();
  t.minutes += minutes;
  t.trainMinutes += trainMinutes;
  t.passengerMinutes += Math.max(0, minutes - trainMinutes);
  map.set(key, t);
}

/** Посчитать заработок по дням и общий итог. */
function buildEarnings(
  map: Map<string, DaySlice>,
  settings: EarningsSettings,
  flags: PayFlags,
): { totals: TripEarnings; parts: EarningsPart[] } | null {
  if (map.size === 0) return null;
  const rate = settings.hourlyRate;
  const parts: EarningsPart[] = [];
  const total: TripEarnings = {
    minutes: 0,
    trainMinutes: 0,
    passengerMinutes: 0,
    nightMinutes: 0,
    singleLoco: flags.singleLoco,
    heavy: flags.heavy,
    extended: flags.extended,
    base: 0,
    night: 0,
    singleLocoPay: 0,
    hazard: 0,
    extendedPay: 0,
    heavyPay: 0,
    total: 0,
  };
  const dates = [...map.keys()].sort();
  for (const date of dates) {
    const t = map.get(date)!;
    if (t.minutes <= 0) continue;
    const trainHours = t.trainMinutes / 60;
    const passengerHours = t.passengerMinutes / 60;
    const base = rate * (trainHours + passengerHours);
    const night = rate * (settings.nightPercent / 100) * (t.nightMinutes / 60);
    const singleLocoPay = flags.singleLoco ? rate * (settings.singleLocoPercent / 100) * trainHours : 0;
    const hazard = rate * (settings.hazardPercent / 100) * trainHours;
    const extendedPay = flags.extended ? rate * (settings.extendedPercent / 100) * trainHours : 0;
    const heavyPay = flags.heavy ? rate * (settings.heavyPercent / 100) * trainHours : 0;
    const part: EarningsPart = {
      date,
      minutes: t.minutes,
      trainMinutes: t.trainMinutes,
      passengerMinutes: t.passengerMinutes,
      nightMinutes: t.nightMinutes,
      base,
      night,
      singleLocoPay,
      hazard,
      extendedPay,
      heavyPay,
      total: base + night + singleLocoPay + hazard + extendedPay + heavyPay,
    };
    parts.push(part);
    total.minutes += part.minutes;
    total.trainMinutes += part.trainMinutes;
    total.passengerMinutes += part.passengerMinutes;
    total.nightMinutes += part.nightMinutes;
    total.base += part.base;
    total.night += part.night;
    total.singleLocoPay += part.singleLocoPay;
    total.hazard += part.hazard;
    total.extendedPay += part.extendedPay;
    total.heavyPay += part.heavyPay;
    total.total += part.total;
  }
  return parts.length > 0 ? { totals: total, parts } : null;
}

/** Разбить смену на части: поездные часы (до 12 ч) и следование пассажиром. */
function addShiftIntervals(
  map: Map<string, DaySlice>,
  start: Date | null,
  fallbackDate: string,
  workedMinutesTotal: number,
  passengerOnly: boolean,
): void {
  if (workedMinutesTotal <= 0) return;
  const trainMinutes = passengerOnly ? 0 : Math.min(workedMinutesTotal, MAX_TRAIN_HOURS * 60);
  if (start) {
    const trainEnd = new Date(start.getTime() + trainMinutes * 60000);
    const end = new Date(start.getTime() + workedMinutesTotal * 60000);
    addInterval(map, start, trainEnd, true);
    addInterval(map, trainEnd, end, false);
  } else {
    addMinutesOnDate(map, fallbackDate, workedMinutesTotal, trainMinutes);
  }
}

function addPassengerLeg(
  map: Map<string, DaySlice>,
  baseDate: string,
  departTime: string,
  arriveTime: string,
): void {
  const minutes = pairDuration(departTime, arriveTime) ?? 0;
  if (minutes <= 0) return;
  const depart = makeDate(baseDate, departTime);
  if (depart) addInterval(map, depart, new Date(depart.getTime() + minutes * 60000), false);
  else addMinutesOnDate(map, baseDate, minutes, 0);
}

function computeTripEarnings(
  trip: Trip,
  settings: EarningsSettings,
): { totals: TripEarnings; parts: EarningsPart[] } | null {
  const worked = workedMinutes(trip);
  const workedMin = worked !== null && worked > 0 ? worked : 0;
  const p = trip.surrender.passenger;
  const legMin = dwellMinutes(p.departTime, p.arriveTime) ?? 0;
  if (workedMin === 0 && legMin <= 0) return null;

  const report = splitReportAt(trip.start.reportAt);
  const handover = splitReportAt(trip.surrender.handoverAt);
  const startRaw = new Date(trip.start.reportAt);
  const start = Number.isNaN(startRaw.getTime()) ? null : startRaw;
  const fallbackDate = report.date || handover.date || todayKey();

  const map = new Map<string, DaySlice>();
  addShiftIntervals(map, start, fallbackDate, workedMin, trip.surrender.passengerOnly === true);
  if (legMin > 0) addPassengerLeg(map, handover.date || fallbackDate, p.departTime, p.arriveTime);

  const weight = parseNum(trip.work.trainWeight);
  const length = parseNum(trip.work.trainLength);
  const flags: PayFlags = {
    singleLoco: weight === 0 && length === 0,
    heavy: (weight > 0 && weight >= settings.heavyWeight) || (length > 0 && length >= settings.longLength),
    extended: trip.work.extendedSection,
  };
  return buildEarnings(map, settings, flags);
}

/** Заработок за одну поездку (смену). null — если не заполнено время работы. */
export function tripEarnings(trip: Trip, settings: EarningsSettings): TripEarnings | null {
  return computeTripEarnings(trip, settings)?.totals ?? null;
}

/** Заработок поездки по календарным дням: ночная смена делится между месяцами. */
export function tripEarningsParts(trip: Trip, settings: EarningsSettings): EarningsPart[] | null {
  return computeTripEarnings(trip, settings)?.parts ?? null;
}

/** Минуты следования пассажиром по одному направлению (туда или обратно). */
function legMinutes(leg: PassengerLeg): number {
  return pairDuration(leg.departTime, leg.arriveTime) ?? 0;
}

function computeManualShiftEarnings(
  shift: ManualShift,
  settings: EarningsSettings,
): { totals: TripEarnings; parts: EarningsPart[] } | null {
  const worked = pairDuration(shift.reportTime, shift.handoverTime);
  const workedMin = worked !== null && worked > 0 ? worked : 0;
  const legTotal = legMinutes(shift.passengerTo) + legMinutes(shift.passengerBack);
  if (workedMin === 0 && legTotal <= 0) return null;

  const map = new Map<string, DaySlice>();
  const fallbackDate = shift.date || todayKey();
  const start = makeDate(shift.date, shift.reportTime);
  addShiftIntervals(map, start, fallbackDate, workedMin, shift.passengerOnly === true);
  addPassengerLeg(map, fallbackDate, shift.passengerTo.departTime, shift.passengerTo.arriveTime);
  addPassengerLeg(map, fallbackDate, shift.passengerBack.departTime, shift.passengerBack.arriveTime);

  const weight = parseNum(shift.trainWeight);
  const length = parseNum(shift.trainLength);
  return buildEarnings(map, settings, {
    singleLoco: weight === 0 && length === 0,
    heavy: (weight > 0 && weight >= settings.heavyWeight) || (length > 0 && length >= settings.longLength),
    extended: shift.extendedSection,
  });
}

/** Заработок за ручную смену из календаря. */
export function manualShiftEarnings(shift: ManualShift, settings: EarningsSettings): TripEarnings | null {
  return computeManualShiftEarnings(shift, settings)?.totals ?? null;
}

/** Заработок ручной смены по календарным дням. */
export function manualShiftEarningsParts(shift: ManualShift, settings: EarningsSettings): EarningsPart[] | null {
  return computeManualShiftEarnings(shift, settings)?.parts ?? null;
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
export function periodStats(
  trips: Trip[],
  settings: EarningsSettings,
  from?: string,
  to?: string,
  manualShifts: ManualShift[] = [],
): EarningsStats {
  const stats = emptyStats();
  const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
  const addParts = (parts: EarningsPart[] | null) => {
    if (!parts) return;
    let counted = false;
    for (const part of parts) {
      if (!inRange(part.date)) continue;
      counted = true;
      stats.minutes += part.minutes;
      stats.trainMinutes += part.trainMinutes;
      stats.passengerMinutes += part.passengerMinutes;
      stats.nightMinutes += part.nightMinutes;
      stats.base += part.base;
      stats.night += part.night;
      stats.singleLocoPay += part.singleLocoPay;
      stats.hazard += part.hazard;
      stats.extendedPay += part.extendedPay;
      stats.heavyPay += part.heavyPay;
      stats.total += part.total;
    }
    if (counted) stats.shifts += 1;
  };
  for (const trip of trips) addParts(tripEarningsParts(trip, settings));
  for (const shift of manualShifts) addParts(manualShiftEarningsParts(shift, settings));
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
