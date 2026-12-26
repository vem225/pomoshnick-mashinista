import { loadData, newId, saveData } from "./storage";

/** Время следования пассажиром: отправление и прибытие, HH:MM. */
export type PassengerLeg = {
  departTime: string;
  arriveTime: string;
};

/** Ручная смена в календаре (краткий режим). */
export type ManualShift = {
  id: string;
  date: string; // YYYY-MM-DD — дата явки
  title: string; // название смены
  crew: string; // локомотивная бригада
  reportTime: string; // время явки, HH:MM
  handoverTime: string; // время сдачи, HH:MM
  passengerOnly: boolean; // вся смена — только следование пассажиром
  trainWeight: string; // вес поезда, т
  trainLength: string; // длина поезда, усл. ваг.
  extendedSection: boolean; // удлинённый участок обслуживания
  passengerTo: PassengerLeg; // следование пассажиром туда
  passengerBack: PassengerLeg; // следование пассажиром обратно
};

const KEY = "manualShifts";

function emptyLeg(): PassengerLeg {
  return { departTime: "", arriveTime: "" };
}

export function emptyManualShift(date: string): ManualShift {
  return {
    id: newId(),
    date,
    title: "",
    crew: "",
    reportTime: "",
    handoverTime: "",
    passengerOnly: false,
    trainWeight: "",
    trainLength: "",
    extendedSection: false,
    passengerTo: emptyLeg(),
    passengerBack: emptyLeg(),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function leg(value: unknown): PassengerLeg {
  const l = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { departTime: text(l.departTime), arriveTime: text(l.arriveTime) };
}

function normalizeShift(raw: unknown, index: number): ManualShift {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id: text(s.id) || `manual-${index}`,
    date: text(s.date),
    title: text(s.title),
    crew: text(s.crew),
    reportTime: text(s.reportTime),
    handoverTime: text(s.handoverTime),
    passengerOnly: s.passengerOnly === true,
    trainWeight: text(s.trainWeight),
    trainLength: text(s.trainLength),
    extendedSection: s.extendedSection === true,
    passengerTo: leg(s.passengerTo),
    passengerBack: leg(s.passengerBack),
  };
}

export function loadManualShifts(): ManualShift[] {
  const raw = loadData<unknown>(KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map(normalizeShift);
}

export function saveManualShifts(shifts: ManualShift[]): boolean {
  return saveData(KEY, shifts);
}
