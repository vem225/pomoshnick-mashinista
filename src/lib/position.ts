/** Примерное положение поезда на пути: километр, пикет, станция и перегон. */

import type { RouteStation } from "./routes";

export type TrainPositionMode = "before" | "moving" | "stopped" | "after" | "manual";

export type TrainPosition = {
  km: number;
  mode: TrainPositionMode;
  station: string; // станция стоянки или выбранная вручную
  fromStation: string; // станция начала перегона (при движении)
  toStation: string; // станция конца перегона (при движении)
  place: string; // строка «Станция …» или «Перегон … — …»
  note: string; // короткое пояснение
};

export type PositionStop = {
  name: string;
  arrival: string;
  departure: string;
  finalArrival?: boolean;
};

type StopEvent = {
  t: number; // минуты от полуночи даты поездки (с учётом перехода через сутки)
  raw: string; // исходное время «ЧЧ:ММ»
  km: number;
  station: string;
  kind: "arrival" | "departure";
};

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
}

/** Время «ЧЧ:ММ» в минутах от полуночи. */
export function parseTimeMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatMinutes(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/** Километр и пикет: пикет — десятая часть километра. */
export function kmPicket(km: number): { km: number; picket: number } {
  const tenths = Math.max(0, Math.round(km * 10));
  return { km: Math.floor(tenths / 10), picket: tenths % 10 };
}

/** Строка вида «142 км, пикет 3». */
export function formatKmPicket(km: number): string {
  const { km: whole, picket } = kmPicket(km);
  return `${whole} км, пикет ${picket}`;
}

/** Полночь даты поездки (из «дата и время явки»), иначе полночь сегодняшнего дня. */
function baseMidnight(reportAt: string, now: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(reportAt.trim());
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return d.getTime();
}

function stationAtKm(stations: RouteStation[], km: number, direction: 1 | -1): { from: string; to: string } {
  const ordered = [...stations].sort((a, b) => (a.km - b.km) * direction);
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    const low = Math.min(a.km, b.km);
    const high = Math.max(a.km, b.km);
    if (km >= low - 0.001 && km <= high + 0.001) {
      return { from: a.name, to: b.name };
    }
  }
  return { from: "", to: "" };
}

/**
 * Примерное положение поезда.
 * Вручную выбранная станция важнее расчёта.
 * Иначе положение считается по времени прибытия и отправления остановок и километрам станций пути.
 */
export function calcTrainPosition(input: {
  stations: RouteStation[];
  stops: PositionStop[];
  reportAt: string;
  now: Date;
  manualStation?: string;
}): TrainPosition | null {
  const { stations, stops, now } = input;
  if (stations.length === 0) return null;

  const kmByName = new Map<string, { km: number; name: string }>();
  for (const s of stations) kmByName.set(norm(s.name), { km: s.km, name: s.name });

  // Ручная станция.
  const manualKey = norm(input.manualStation ?? "");
  if (manualKey) {
    const found = kmByName.get(manualKey);
    if (found) {
      return {
        km: found.km,
        mode: "manual",
        station: found.name,
        fromStation: "",
        toStation: "",
        place: `Станция ${found.name}`,
        note: "Выбрано вручную. Чтобы вернуться к расчёту по времени, выберите «Считать по времени».",
      };
    }
  }

  // События: прибытие и отправление по остановкам, у которых название совпало со станцией пути.
  const events: StopEvent[] = [];
  let day = 0;
  let prevRaw = -1;
  for (const stop of stops) {
    const match = kmByName.get(norm(stop.name));
    for (const field of ["arrival", "departure"] as const) {
      const raw = stop[field];
      const minutes = parseTimeMinutes(raw);
      if (minutes === null) continue;
      if (prevRaw >= 0 && minutes < prevRaw) day += 1;
      prevRaw = minutes;
      if (!match) continue;
      events.push({
        t: minutes + day * 1440,
        raw,
        km: match.km,
        station: match.name,
        kind: field,
      });
    }
  }
  if (events.length === 0) return null;

  const first = events[0];
  const last = events[events.length - 1];
  const nowMin = (now.getTime() - baseMidnight(input.reportAt, now)) / 60000;

  if (events.length === 1 || nowMin < first.t) {
    return {
      km: first.km,
      mode: "before",
      station: first.station,
      fromStation: "",
      toStation: "",
      place: `Станция ${first.station}`,
      note: `Отправление в ${first.raw}. Пока поезд не отправился, показываю станцию отправления.`,
    };
  }
  if (nowMin >= last.t) {
    return {
      km: last.km,
      mode: "after",
      station: last.station,
      fromStation: "",
      toStation: "",
      place: `Станция ${last.station}`,
      note: `Прибытие в ${last.raw}. Поезд уже на станции прибытия.`,
    };
  }

  let i = 0;
  while (i < events.length - 2 && events[i + 1].t <= nowMin) i += 1;
  const a = events[i];
  const b = events[i + 1];

  // Стоянка на станции: километр не меняется.
  if (Math.abs(b.km - a.km) < 0.05) {
    const arr = a.kind === "arrival" ? a.raw : "";
    const dep = b.kind === "departure" ? b.raw : "";
    const parts: string[] = [];
    if (arr) parts.push(`прибытие ${arr}`);
    if (dep) parts.push(`отправление ${dep}`);
    return {
      km: a.km,
      mode: "stopped",
      station: a.station,
      fromStation: "",
      toStation: "",
      place: `Станция ${a.station}`,
      note: parts.length > 0 ? `Стоянка: ${parts.join(", ")}.` : "Поезд на станции.",
    };
  }

  // Движение между точками: линейно по времени.
  const total = Math.max(1, b.t - a.t);
  const frac = Math.min(1, Math.max(0, (nowMin - a.t) / total));
  const km = a.km + (b.km - a.km) * frac;
  const direction: 1 | -1 = b.km >= a.km ? 1 : -1;
  const segment = stationAtKm(stations, km, direction);
  const place = segment.from && segment.to ? `Перегон ${segment.from} — ${segment.to}` : "Между станциями";
  const arr = b.raw;
  return {
    km,
    mode: "moving",
    station: segment.from,
    fromStation: segment.from,
    toStation: segment.to,
    place,
    note: `Примерно, по времени и расписанию остановок. Следующая точка — ${b.station || "станция"}, прибытие в ${formatMinutes(
      parseTimeMinutes(arr) ?? 0,
    )}.`,
  };
}
