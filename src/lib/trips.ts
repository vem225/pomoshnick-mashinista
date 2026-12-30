import { loadData, newId, saveData } from "./storage";
import { loadDriverProfile, type DriverProfile } from "./settings";
import { stationFromDepot } from "./depots";
import {
  normalizeBraking,
  type StopBraking,
  type StopTrackProfile,
  type StopTrainKind,
} from "./stopNorms";

export type Check = "ok" | "bad" | null;

export type SandPipe = "ok" | "warn" | "bad" | null;

export type SandAxis = {
  upper: SandPipe;
  lower: SandPipe;
};

export type MeterValues = {
  a1: string;
  b1: string;
  a2: string;
  b2: string;
};

export type CrewPerson = {
  name: string; // фамилия
  tab: string; // табельный номер
};

export type TripCrew = {
  tchm: CrewPerson;
  tchmp: CrewPerson;
  extra: CrewPerson[]; // 3-е, 4-е и 5-е лицо
};

export type TripStart = {
  reportAt: string; // YYYY-MM-DDTHH:mm — дата и время явки
  departureStation: string; // станция отправления
  arrivalStation: string; // станция назначения
  sections: number; // количество секций, 1..4
  smeSections: number; // количество секций СМЕ, 1..4 (когда включено СМЕ)
  crew: TripCrew;
  locomotive: string;
  locomotiveNumber: string;
  sme: boolean;
  track: string;
  recordingDevice: string; // лента / кассета / модуль / БЛОК
};

export type TripEnd = {
  handover1: string; // HH:MM, сдача 1
  report2: string; // HH:MM, явка 2
  handover2: string; // HH:MM, сдача 2
};

/** Состояние ТА. Пустая строка — не выбрано. */
export type TaState = "" | "oplombirovana" | "v-nalichii" | "razoborudovana";

export type TripAcceptance = {
  journalChecked: Check;
  journalNote: string;
  safetyDevices: Check;
  horn: Check;
  whistle: Check;
  sandBunkers: Check;
  brakeShoes: number;
  brakeShoesMatchJournal: Check;
  extinguishers: number;
  extinguishersMatchJournal: Check;
  stovesSeats: Check;
  spareSeats: Check;
  ta: TaState;
  meterChecked: Check;
  meter: MeterValues;
  recuperationChecked: Check;
  recuperation: MeterValues;
  startTime: string; // начало приёмки, HH:MM
  endTime: string; // конец приёмки, HH:MM
  kpOutTime: string; // проследование КП при выходе, HH:MM
  kpOutOnTracks: boolean; // КП на путях — время не нужно
  normScenario: string; // выбранный сценарий нормы ПЗВ
};

export type TripSand = {
  swaps: boolean[]; // по одному флагу на группу секций: [группа 1, группа 2 (СМЕ)]
  axes: SandAxis[]; // до 16 колёсных пар
};

/** Поездка туда или обратно. */
export type TripDirection = "outbound" | "return";

/** Остановка в пути. */
export type TripStop = {
  id: string;
  name: string; // название остановки
  arrival: string; // время прибытия, HH:MM
  departure: string; // время отправления, HH:MM
  dwell: number; // минут простоял
  braking: StopBraking; // вид торможения при остановке (для нормы стоянки)
  finalArrival: boolean; // окончательное прибытие (только у последней остановки)
};

/** Включённая группа постоянных ограничений скорости (снимок текста на момент включения). */
export type PermanentLimit = {
  id: string; // id группы из справочника
  name: string; // название группы
  text: string; // текст ограничений
};

/** Поездная работа. */
export type TripWork = {
  departure: string; // откуда отправляемся, например «Рыбное»
  trainNumber: string; // номер поезда
  stretchFrom: string; // станция отправления перегона
  stretchTo: string; // станция назначения перегона
  routeVia: string; // id пути (через что едем), например «voskresensk»
  routeTrack: string; // путь следования по участкам: вручную или автоматически
  permanentLimits: PermanentLimit[]; // постоянные выписки скоростей: включённые группы
  stops: TripStop[]; // остановки в пути
  limitNotes: string; // ограничения скорости и пробы тормозов (одно поле)
  limitNotesMarks: HighlightMark[]; // ручные цветовые выделения в поле ограничений и проб
  limitChecked: Record<string, string>; // проследованные ограничения: строка -> время
  remarks: string; // замечания и приказы по поездке (заметка)
  trainWeight: string; // вес поезда, т
  trainLength: string; // длина поезда, усл. ваг.
  extendedSection: boolean; // удлинённый участок обслуживания
  trainKind: StopTrainKind; // тип поезда для нормы стоянки: грузовой или пассажирский
  trackProfile: StopTrackProfile; // профиль пути для нормы стоянки: равнинный или горный
  coldWeather: boolean; // мороз: время выдержки после торможения ×1,5
  positionStation: string; // станция, выбранная вручную для показания километра
  emptyWagons: boolean; // есть порожние вагоны: при импорте берутся скорости для порожних вагонов
};

/** Следование пассажиром после смены. */
export type TripPassenger = {
  trainNumber: string; // номер поезда
  departStation: string; // станция отправления
  departTime: string; // время отправления, HH:MM
  arriveStation: string; // станция прибытия
  arriveTime: string; // время прибытия, HH:MM
};

/** Сдача локомотива. */
export type TripSurrender = {
  handoverAt: string; // YYYY-MM-DDTHH:mm — дата и время сдачи
  normScenario: string; // выбранный сценарий нормы ПЗВ (сдача в депо)
  passengerOnly: boolean; // вся поездка — только следование пассажиром
  passenger: TripPassenger; // следование пассажиром
  startTime: string; // начало приёмки, HH:MM
  endTime: string; // конец приёмки, HH:MM
  kpInTime: string; // проследование КП при заходе, HH:MM
  kpInOnTracks: boolean; // КП на путях — время не нужно
  meterChecked: Check;
  meter: MeterValues;
  recuperationChecked: Check;
  recuperation: MeterValues;
  handBrakes: Check; // ручные тормоза затянуты
  handBrakesCount: number; // количество затянутых ручных тормозов
  trainSecured: Check; // состав закреплён
  shoesCount: number; // количество тормозных башмаков
  shoeNumbers: string; // номера башмаков
};

/** Получение документов: справочные сведения для оформления документов. */
export type TripDocuments = {
  track: string; // путь, на котором стоит локомотив (только вручную)
  station: string; // станция отправления (подставляется из «Начала»)
  arrivalStation: string; // станция назначения (подставляется из «Начала»)
  tchmDepot: string; // депо приписки машиниста (своё подставляется из «Настроек»)
  tchmpDepot: string; // депо приписки помощника машиниста
  licenseNumber: string; // номер удостоверения
  offShoes: Check; // съезжали с тормозных башмаков
  onAir: Check; // брали локомотив на воздух
};

export type Trip = {
  id: string;
  createdAt: string;
  updatedAt: string;
  pairId: string; // общий ключ для пары «туда» и «обратно»
  direction: TripDirection;
  start: TripStart;
  end: TripEnd;
  acceptance: TripAcceptance;
  runningGear: Check;
  sandAcceptance: TripSand; // пескоподача при приёмке
  documents: TripDocuments; // получение документов
  work: TripWork; // поездная работа
  sandSurrender: TripSand; // пескоподача при сдаче
  surrender: TripSurrender; // сдача
};

export const LETTERS = ["А", "Б", "В", "Г"];
export const MAX_SECTIONS_PER_GROUP = 4; // максимум секций в одной группе
export const AXES_PER_SECTION = 4; // колёсных пар в секции
export const GROUP_AXES = MAX_SECTIONS_PER_GROUP * AXES_PER_SECTION; // 16 на группу
export const AXES_COUNT = GROUP_AXES * 2; // 32 на обе группы
export const EXTRA_LABELS = ["3-е лицо", "4-е лицо", "5-е лицо"];

/** Подписи секций счётчиков: А — секция 1, Б — секция 2. */
export function meterFields(showSecond: boolean): { id: keyof MeterValues; label: string }[] {
  return [
    { id: "a1", label: "Секция А(1)" },
    { id: "b1", label: "Секция Б(2)" },
    ...(showSecond
      ? [
          { id: "a2" as const, label: "СМЕ: Секция А(1)" },
          { id: "b2" as const, label: "СМЕ: Секция Б(2)" },
        ]
      : []),
  ];
}

const KEY = "trips";

export function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatTripDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
}

/** Разобрать «дата и время явки» на дату YYYY-MM-DD и время HH:MM. */
export function splitReportAt(reportAt: string): { date: string; time: string } {
  const [date = "", time = ""] = reportAt.split("T");
  return { date, time: time.slice(0, 5) };
}

export function formatReportAt(reportAt: string): string {
  const { date, time } = splitReportAt(reportAt);
  const d = formatTripDate(date);
  if (!d) return "";
  return time ? `${d}, ${time}` : d;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function check(value: unknown): Check {
  return value === "ok" || value === "bad" ? value : null;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Количество секций: 1..4, по умолчанию 2. */
function sectionsCount(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 2;
  return Math.min(MAX_SECTIONS_PER_GROUP, Math.max(1, n));
}

function meter(value: unknown): MeterValues {
  const m = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { a1: text(m.a1), b1: text(m.b1), a2: text(m.a2), b2: text(m.b2) };
}

function sandPipe(value: unknown): SandPipe {
  return value === "ok" || value === "warn" || value === "bad" ? value : null;
}

function emptyAxes(): SandAxis[] {
  return Array.from({ length: AXES_COUNT }, () => ({ upper: null, lower: null }));
}

export function emptySand(): TripSand {
  return { swaps: [false, false], axes: emptyAxes() };
}

function normalizeSand(value: unknown): TripSand {
  const s = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const rawAxes = Array.isArray(s.axes) ? s.axes : [];
  const axes = emptyAxes();
  const readAxis = (src: unknown): SandAxis => {
    const a = (src && typeof src === "object" ? src : {}) as Record<string, unknown>;
    return { upper: sandPipe(a.upper), lower: sandPipe(a.lower) };
  };
  // Старый формат: на группу 8 колёсных пар (2 секции). Новый: 16 (до 4 секций).
  const legacyAxes = rawAxes.length > 0 && rawAxes.length <= 16;
  if (legacyAxes) {
    for (let sec = 0; sec < 2; sec++) {
      for (let pos = 0; pos < AXES_PER_SECTION; pos++) {
        const old = sec * AXES_PER_SECTION + pos;
        if (rawAxes[old] !== undefined) axes[old] = readAxis(rawAxes[old]);
        const old2 = 8 + old;
        if (rawAxes[old2] !== undefined) axes[GROUP_AXES + old] = readAxis(rawAxes[old2]);
      }
    }
  } else {
    for (let i = 0; i < AXES_COUNT; i++) {
      if (rawAxes[i] !== undefined) axes[i] = readAxis(rawAxes[i]);
    }
  }
  // Старый флаг swapped менял надписи сразу в обеих группах.
  const rawSwaps = Array.isArray(s.swaps) ? s.swaps : null;
  const legacy = s.swapped === true;
  const swaps = [0, 1].map((i) => (rawSwaps ? rawSwaps[i] === true : legacy));
  return { swaps, axes };
}

export function emptyMeter(): MeterValues {
  return { a1: "", b1: "", a2: "", b2: "" };
}

export function emptyPassenger(): TripPassenger {
  return { trainNumber: "", departStation: "", departTime: "", arriveStation: "", arriveTime: "" };
}

export function emptyDocuments(): TripDocuments {
  return {
    track: "",
    station: "",
    arrivalStation: "",
    tchmDepot: "",
    tchmpDepot: "",
    licenseNumber: "",
    offShoes: null,
    onAir: null,
  };
}

function normalizeDocuments(value: unknown): TripDocuments {
  const d = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    track: text(d.track),
    station: text(d.station),
    arrivalStation: text(d.arrivalStation),
    tchmDepot: text(d.tchmDepot),
    tchmpDepot: text(d.tchmpDepot),
    licenseNumber: text(d.licenseNumber),
    offShoes: check(d.offShoes),
    onAir: check(d.onAir),
  };
}

/** Станция отправления поездки: из «Начала», затем из «Поездной работы». */
export function tripDepartureStation(trip: Trip): string {
  return (
    trip.start.departureStation.trim() ||
    trip.work.departure.trim() ||
    trip.work.stretchFrom.trim()
  );
}

/** Станция назначения поездки: из «Начала», затем из перегона. */
export function tripArrivalStation(trip: Trip): string {
  return trip.start.arrivalStation.trim() || trip.work.stretchTo.trim();
}

/** Депо приписки машиниста: своё — из «Настроек», второе — вручную. */
export function driverDepotFor(role: "tchm" | "tchmp", profile: DriverProfile): string {
  return profile.role === role ? profile.depot.trim() : "";
}

export function emptySurrender(): TripSurrender {
  return {
    handoverAt: "",
    normScenario: "",
    passengerOnly: false,
    passenger: emptyPassenger(),
    startTime: "",
    endTime: "",
    kpInTime: "",
    kpInOnTracks: false,
    meterChecked: null,
    meter: emptyMeter(),
    recuperationChecked: null,
    recuperation: emptyMeter(),
    handBrakes: null,
    handBrakesCount: 0,
    trainSecured: null,
    shoesCount: 0,
    shoeNumbers: "",
  };
}

function normalizeDirection(value: unknown): TripDirection {
  return value === "return" ? "return" : "outbound";
}

export const MARK_COLORS = ["yellow", "green", "blue", "pink", "orange"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];
export type HighlightMark = { start: number; end: number; color: MarkColor };

/** Слова, по которым строка считается пробой тормозов и красится зелёным. */
const BRAKE_WORD_RE = /(?:^|[^А-Яа-яЁёA-Za-z])(?:пт|зпт|проба)(?=$|[^А-Яа-яЁёA-Za-z])/i;

/**
 * Автоматическая раскраска строк поля «Ограничения и пробы».
 * Розовый — строки из включённых постоянных выписок скоростей.
 * Зелёный — строки со словами ПТ, ЗПТ, Проба, Проба тормозов.
 * Жёлтый — всё, что вписано вручную.
 */
export function autoLimitMarks(value: string, permanentLines: string[]): HighlightMark[] {
  const permanent = new Set(permanentLines.map((l) => l.trim().toLowerCase()).filter(Boolean));
  const out: HighlightMark[] = [];
  let pos = 0;
  for (const raw of value.split("\n")) {
    const lineStart = pos;
    pos += raw.length + 1;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const start = lineStart + raw.indexOf(trimmed);
    const end = start + trimmed.length;

    // Ограничения скорости 90 не выделяются никаким цветом.
    const has90 = /(^|[^0-9])90([^0-9]|$)/.test(trimmed);

    const isPermanent = permanent.has(trimmed.toLowerCase());
    const isStationOrStretch =
      /^Станция\b/i.test(trimmed) || /^.+?\s[—–-]\s.+?:/.test(trimmed);

    if (isPermanent) {
      if (has90) {
        // Не красим 90, но остальные скорости/км/пикеты можно.
      }
      const localMarks: { s: number; e: number }[] = [];
      const addMatch = (re: RegExp) => {
        let m: RegExpExecArray | null;
        re.lastIndex = 0;
        while ((m = re.exec(trimmed)) !== null) {
          if (m[0].includes("90")) {
            // пропускаем участки, где есть скорость 90
            if (/90/.test(m[0])) continue;
          }
          const ms = start + m.index;
          const me = ms + m[0].length;
          localMarks.push({ s: ms, e: me });
        }
      };
      // Километры.
      addMatch(/\d+(?:[,.]\d+)?\s*км/gi);
      // Пикеты.
      addMatch(/пк\s*\d+/gi);
      // Скорости с «км/ч».
      addMatch(/\d+(?:[,.]\d+)?\s*км\/ч/gi);
      // Списки скоростей через слэш (80/40, 60/50/40), если все числа не меньше 15.
      const slashRe = /\d+(?:[,.]\d+)?(?:\/\d+(?:[,.]\d+)?)+/g;
      let sm: RegExpExecArray | null;
      while ((sm = slashRe.exec(trimmed)) !== null) {
        const parts = sm[0].split("/").map((x) => Number(x.replace(",", ".")));
        if (parts.some((n) => !Number.isFinite(n) || n < 15)) continue;
        if (sm[0].includes("90")) continue;
        localMarks.push({ s: start + sm.index, e: start + sm.index + sm[0].length });
      }
      for (const lm of localMarks) {
        out.push({ start: lm.s, end: lm.e, color: "pink" });
      }
      continue;
    }

    if (has90 && !isStationOrStretch) {
      // Строка с ограничением скорости 90 не выделяется.
      continue;
    }

    const color: MarkColor = BRAKE_WORD_RE.test(trimmed)
      ? "green"
      : isStationOrStretch
        ? "blue"
        : "yellow";
    out.push({ start, end, color });
  }
  return out;
}

/** Наложить ручные выделения поверх автоматических: ручные важнее. */
export function mergeMarks(base: HighlightMark[], top: HighlightMark[]): HighlightMark[] {
  if (top.length === 0) return base;
  let out = base;
  for (const t of top) {
    const next: HighlightMark[] = [];
    for (const m of out) {
      if (m.end <= t.start || m.start >= t.end) {
        next.push(m);
        continue;
      }
      if (m.start < t.start) next.push({ ...m, end: t.start });
      if (m.end > t.end) next.push({ ...m, start: t.end });
    }
    out = next;
  }
  const all = [...out, ...top].sort((a, b) => a.start - b.start);
  const merged: HighlightMark[] = [];
  for (const m of all) {
    const last = merged[merged.length - 1];
    if (last && m.start < last.end) continue;
    if (last && last.color === m.color && m.start <= last.end) {
      last.end = Math.max(last.end, m.end);
      continue;
    }
    merged.push({ ...m });
  }
  return merged;
}

/** Выделения цвета: только допустимые цвета и диапазоны внутри текста. */
function normalizeLimitChecked(value: unknown, limitNotes: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== "object") return out;
  const raw = value as Record<string, unknown>;
  const lines = new Set(limitNotes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== "string" || !k.trim()) continue;
    if (typeof v !== "string") continue;
    if (!lines.has(k.trim())) continue;
    out[k.trim()] = v.trim();
  }
  return out;
}

function marks(value: unknown, length: number): HighlightMark[] {
  if (!Array.isArray(value)) return [];
  const out: HighlightMark[] = [];
  for (const raw of value.slice(0, 500)) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    const start = Math.max(0, Math.min(length, Math.floor(Number(m.start))));
    const end = Math.max(0, Math.min(length, Math.floor(Number(m.end))));
    const color = MARK_COLORS.find((c) => c === m.color);
    if (!color || !(end > start)) continue;
    out.push({ start, end, color });
  }
  out.sort((a, b) => a.start - b.start);
  const merged: HighlightMark[] = [];
  for (const m of out) {
    const last = merged[merged.length - 1];
    if (last && m.start < last.end) {
      if (m.end > last.end) last.end = m.end;
      continue;
    }
    merged.push({ ...m });
  }
  return merged;
}

function normalizePermanentLimits(value: unknown): PermanentLimit[] {
  if (!Array.isArray(value)) return [];
  const out: PermanentLimit[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < value.length && out.length < 100; i++) {
    const raw = value[i];
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const id = text(r.id) || `limit-${i}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = text(r.name).slice(0, 120);
    const body = text(r.text).slice(0, 20000);
    if (!name && !body) continue;
    out.push({ id, name, text: body });
  }
  return out;
}

function normalizeWork(value: unknown): TripWork {
  const w = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const rawStops = Array.isArray(w.stops) ? w.stops : [];
  const stops: TripStop[] = rawStops.slice(0, 100).map((raw, i) => {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return {
      id: text(s.id) || `stop-${i}`,
      name: text(s.name),
      arrival: text(s.arrival),
      departure: text(s.departure),
      dwell: count(s.dwell),
      braking: normalizeBraking(s.braking),
      finalArrival: s.finalArrival === true,
    };
  });
  // Окончательное прибытие бывает только у последней остановки.
  stops.forEach((stop, i) => {
    if (i !== stops.length - 1) stop.finalArrival = false;
  });
  const permanentLimits = normalizePermanentLimits(w.permanentLimits);
  // Старые отдельные поля (ограничения скорости и пробы тормозов) сводим в одно.
  const legacySpeed = text(w.speedLimits);
  const legacyBrake = text(w.brakeTests);
  let limitNotes = text(w.limitNotes);
  if (!limitNotes.trim()) {
    const parts: string[] = [];
    for (const g of permanentLimits) if (g.text.trim()) parts.push(g.text.trim());
    if (legacySpeed.trim()) parts.push(legacySpeed.trim());
    if (legacyBrake.trim()) parts.push(legacyBrake.trim());
    limitNotes = parts.join("\n");
  } else if (legacyBrake.trim() && !limitNotes.includes(legacyBrake.trim())) {
    limitNotes = `${limitNotes.replace(/\s+$/, "")}\n${legacyBrake.trim()}`;
  }
  return {
    departure: text(w.departure),
    trainNumber: text(w.trainNumber),
    stretchFrom: text(w.stretchFrom),
    stretchTo: text(w.stretchTo),
    routeVia: text(w.routeVia),
    routeTrack: text(w.routeTrack),
    permanentLimits,
    stops,
    limitNotes,
    limitNotesMarks: marks(w.limitNotesMarks, limitNotes.length),
    limitChecked: normalizeLimitChecked(w.limitChecked, limitNotes),
    remarks: text(w.remarks),
    trainWeight: text(w.trainWeight),
    trainLength: text(w.trainLength),
    extendedSection: w.extendedSection === true,
    trainKind: w.trainKind === "passenger" ? "passenger" : "freight",
    trackProfile: w.trackProfile === "mountain" ? "mountain" : "plain",
    coldWeather: w.coldWeather === true,
    positionStation: text(w.positionStation),
    emptyWagons: w.emptyWagons === true,
  };
}

/** Минуты простоя между прибытием и отправлением. Через полночь — плюс сутки. */
export function dwellMinutes(arrival: string, departure: string): number | null {
  return pairDuration(arrival, departure);
}

function normalizeSurrender(value: unknown): TripSurrender {
  const base = emptySurrender();
  if (!value || typeof value !== "object") return base;
  const s = value as Record<string, unknown>;
  const p = (s.passenger && typeof s.passenger === "object" ? s.passenger : {}) as Record<string, unknown>;
  return {
    handoverAt: text(s.handoverAt),
    normScenario: text(s.normScenario),
    passengerOnly: s.passengerOnly === true,
    passenger: {
      trainNumber: text(p.trainNumber),
      departStation: text(p.departStation),
      departTime: text(p.departTime),
      arriveStation: text(p.arriveStation),
      arriveTime: text(p.arriveTime),
    },
    startTime: text(s.startTime),
    endTime: text(s.endTime),
    kpInTime: text(s.kpInTime),
    kpInOnTracks: s.kpInOnTracks === true || s.kpIn === "ok",
    meterChecked: check(s.meterChecked),
    meter: meter(s.meter),
    recuperationChecked: check(s.recuperationChecked),
    recuperation: meter(s.recuperation),
    handBrakes: check(s.handBrakes),
    handBrakesCount: count(s.handBrakesCount),
    trainSecured: check(s.trainSecured),
    shoesCount: count(s.shoesCount),
    shoeNumbers: text(s.shoeNumbers),
  };
}

function emptyPerson(): CrewPerson {
  return { name: "", tab: "" };
}

/** Человек из старого формата (только табельный номер) или из нового. */
function person(value: unknown): CrewPerson {
  if (typeof value === "string") return { name: "", tab: value };
  const p = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { name: text(p.name), tab: text(p.tab) };
}

export function createEmptyTrip(id: string = newId()): Trip {
  return buildEmptyTrip(id);
}

/** Новая поездка: своя должность, фамилия и табельный из «Настроек» уже стоят в бригаде. */
export function createNewTrip(id: string = newId()): Trip {
  const trip = buildEmptyTrip(id);
  const profile = loadDriverProfile();
  // Поездка туда: станция отправления — по депо приписки из «Настроек».
  const station = stationFromDepot(profile.depot);
  const withStation: Trip = station
    ? { ...trip, start: { ...trip.start, departureStation: station } }
    : trip;
  const me: CrewPerson = { name: profile.name.trim(), tab: profile.tab.trim() };
  if (!me.name && !me.tab) return withStation;
  const crew: TripCrew =
    profile.role === "tchmp" ? { ...withStation.start.crew, tchmp: me } : { ...withStation.start.crew, tchm: me };
  return { ...withStation, start: { ...withStation.start, crew } };
}

function buildEmptyTrip(id: string = newId()): Trip {
  const now = new Date().toISOString();
  return {
    id,
    createdAt: now,
    updatedAt: now,
    pairId: "",
    direction: "outbound",
    start: {
      reportAt: "",
      departureStation: "",
      arrivalStation: "",
      sections: 2,
      smeSections: 2,
      crew: { tchm: emptyPerson(), tchmp: emptyPerson(), extra: [] },
      locomotive: "",
      locomotiveNumber: "",
      sme: false,
      track: "",
      recordingDevice: "лента",
    },
    end: { handover1: "", report2: "", handover2: "" },
    acceptance: {
      journalChecked: null,
      journalNote: "",
      safetyDevices: null,
      horn: null,
      whistle: null,
      sandBunkers: null,
      brakeShoes: 0,
      brakeShoesMatchJournal: null,
      extinguishers: 0,
      extinguishersMatchJournal: null,
      stovesSeats: null,
      spareSeats: null,
      ta: "",
      meterChecked: null,
      meter: emptyMeter(),
      recuperationChecked: null,
      recuperation: emptyMeter(),
      startTime: "",
      endTime: "",
      kpOutTime: "",
      kpOutOnTracks: false,
      normScenario: "",
    },
    runningGear: null,
    sandAcceptance: emptySand(),
    documents: emptyDocuments(),
    work: {
      departure: "",
      trainNumber: "",
      stretchFrom: "",
      stretchTo: "",
      routeVia: "",
      routeTrack: "",
      permanentLimits: [],
      stops: [],
      limitNotes: "",
      limitNotesMarks: [],
      limitChecked: {},
      remarks: "",
      trainWeight: "",
      trainLength: "",
      extendedSection: false,
      trainKind: "freight",
      trackProfile: "plain",
      coldWeather: false,
      positionStation: "",
      emptyWagons: false,
    },
    sandSurrender: emptySand(),
    surrender: emptySurrender(),
  };
}

/** Привести запись к текущей структуре. Нужно для старых и повреждённых данных. */
export function normalizeTrip(raw: unknown): Trip {
  const base = createEmptyTrip();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const rStart = (r.start && typeof r.start === "object" ? r.start : {}) as Record<string, unknown>;
  const rCrew = (rStart.crew && typeof rStart.crew === "object" ? rStart.crew : {}) as Record<string, unknown>;
  const rEnd = (r.end && typeof r.end === "object" ? r.end : {}) as Record<string, unknown>;
  const rAcc = (r.acceptance && typeof r.acceptance === "object" ? r.acceptance : {}) as Record<string, unknown>;
  const extra = Array.isArray(rCrew.extra) ? rCrew.extra.slice(0, EXTRA_LABELS.length).map(person) : [];
  const taRaw = text(rAcc.ta);
  // Старый вариант «Под пломбой» убран: он совпадает с «Опломбирована».
  const ta: TaState =
    taRaw === "pod-plomboy" || taRaw === "oplombirovana"
      ? "oplombirovana"
      : taRaw === "v-nalichii" || taRaw === "razoborudovana"
        ? taRaw
        : "";
  const rWork = (r.work && typeof r.work === "object" ? r.work : {}) as Record<string, unknown>;
  const legacyDate = text(rStart.date) || text(r.date);
  const legacyTime = text(rStart.reportTime);
  const reportAt = text(rStart.reportAt) || (legacyDate ? `${legacyDate}T${legacyTime || "00:00"}` : "");
  return {
    id: text(r.id) || base.id,
    createdAt: text(r.createdAt) || base.createdAt,
    updatedAt: text(r.updatedAt) || base.updatedAt,
    pairId: text(r.pairId),
    direction: normalizeDirection(r.direction),
    start: {
      reportAt,
      departureStation:
        text(rStart.departureStation) || text(rWork.departure) || text(rWork.stretchFrom),
      arrivalStation: text(rStart.arrivalStation) || text(rWork.stretchTo),
      sections: sectionsCount(rStart.sections),
      smeSections: sectionsCount(rStart.smeSections),
      crew: { tchm: person(rCrew.tchm), tchmp: person(rCrew.tchmp), extra },
      locomotive: text(rStart.locomotive),
      locomotiveNumber: text(rStart.locomotiveNumber),
      sme: rStart.sme === true,
      track: text(rStart.track),
      recordingDevice: text(rStart.recordingDevice) || "лента",
    },
    end: {
      handover1: text(rEnd.handover1),
      report2: text(rEnd.report2),
      handover2: text(rEnd.handover2),
    },
    acceptance: {
      journalChecked: check(rAcc.journalChecked),
      journalNote: text(rAcc.journalNote),
      safetyDevices: check(rAcc.safetyDevices),
      horn: check(rAcc.horn),
      whistle: check(rAcc.whistle),
      sandBunkers: check(rAcc.sandBunkers),
      brakeShoes: count(rAcc.brakeShoes),
      brakeShoesMatchJournal: check(rAcc.brakeShoesMatchJournal),
      extinguishers: count(rAcc.extinguishers),
      extinguishersMatchJournal: check(rAcc.extinguishersMatchJournal),
      stovesSeats: check(rAcc.stovesSeats),
      spareSeats: check(rAcc.spareSeats),
      ta,
      meterChecked: check(rAcc.meterChecked),
      meter: meter(rAcc.meter),
      recuperationChecked: check(rAcc.recuperationChecked),
      recuperation: meter(rAcc.recuperation),
      startTime: text(rAcc.startTime),
      endTime: text(rAcc.endTime),
      kpOutTime: text(rAcc.kpOutTime),
      kpOutOnTracks: rAcc.kpOutOnTracks === true || rAcc.kpOut === "ok",
      normScenario: text(rAcc.normScenario),
    },
    runningGear: check(r.runningGear),
    sandAcceptance: normalizeSand(r.sandAcceptance ?? r.sand),
    documents: normalizeDocuments(r.documents),
    work: normalizeWork(r.work),
    sandSurrender: normalizeSand(r.sandSurrender),
    surrender: normalizeSurrender(r.surrender),
  };
}

export function loadTrips(): Trip[] {
  const trips = loadData<unknown>(KEY, []);
  if (!Array.isArray(trips)) return [];
  return trips.filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === "object").map(normalizeTrip);
}

export function saveTrips(trips: Trip[]): boolean {
  return saveData(KEY, trips);
}

/** Поездка без единого введённого значения (дата по умолчанию не считается). */
export function isTripEmpty(trip: Trip): boolean {
  const base = createEmptyTrip(trip.id);
  const data = (t: Trip) =>
    JSON.stringify([
      t.start,
      t.end,
      t.acceptance,
      t.runningGear,
      t.sandAcceptance,
      t.documents,
      t.work,
      t.sandSurrender,
      t.surrender,
    ]);
  const text = data(trip);
  // Поездка только с подставленной из настроек бригадой тоже считается пустой.
  return text === data(base) || text === data(createNewTrip(trip.id));
}

function toMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Минуты между двумя значениями HH:MM. Если конец раньше начала — через полночь. */
export function pairDuration(start: string, end: string): number | null {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === null || e === null) return null;
  return e >= s ? e - s : e + 24 * 60 - s;
}

/** Отработанные минуты: от даты и времени явки до даты и времени сдачи. */
export function workedMinutes(trip: Trip): number | null {
  const start = new Date(trip.start.reportAt);
  const end = new Date(trip.surrender.handoverAt);
  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
    const diff = Math.round((end.getTime() - start.getTime()) / 60000);
    return diff > 0 ? diff : null;
  }
  // Старый формат: время в полях «Начала» (сдача 1 и явка 2 — сдача 2).
  const first = pairDuration(splitReportAt(trip.start.reportAt).time, trip.end.handover1);
  const second = pairDuration(trip.end.report2, trip.end.handover2);
  if (first === null && second === null) return null;
  return (first ?? 0) + (second ?? 0);
}

/** Маршрут поездки из перегона: «Рыбное — Бекасово», если заполнено. */
export function tripRoute(trip: Trip): string {
  const from = trip.work.stretchFrom.trim();
  const to = trip.work.stretchTo.trim();
  if (from && to) return `${from} — ${to}`;
  return from || to;
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}
