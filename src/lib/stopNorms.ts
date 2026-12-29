/** Нормы минимальной стоянки после торможения (из справочника: Тормоза → «Время стоянки после торможения»). */

export type StopBraking = "" | "partial" | "full" | "emergency";
export type StopTrainKind = "freight" | "passenger";
export type StopTrackProfile = "plain" | "mountain";

export const STOP_BRAKING_OPTIONS: { id: StopBraking; label: string }[] = [
  { id: "", label: "Не выбрано" },
  { id: "partial", label: "Частичное служебное (ступень)" },
  { id: "full", label: "Полное служебное" },
  { id: "emergency", label: "Экстренное" },
];

export function brakingLabel(value: StopBraking): string {
  return STOP_BRAKING_OPTIONS.find((o) => o.id === value)?.label ?? "Не выбрано";
}

export function normalizeBraking(value: unknown): StopBraking {
  return value === "partial" || value === "full" || value === "emergency" ? value : "";
}

export const STOP_NORM_SOURCE = "Справочник → Тормоза → «Время стоянки после торможения»";

/** Минуты в виде «2 мин» или «1,5 мин». */
export function formatStopMinutes(minutes: number): string {
  const rounded = Math.round(minutes * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
  return `${text} мин`;
}

export type StopNorm = {
  minutes: number; // минимум стоянки с учётом мороза
  base: number; // минимум без мороза
  title: string; // например: «Полное служебное · грузовой поезд · равнинный профиль»
  reason: string; // почему столько
  note: string; // оговорка про длину поезда и мороз
};

/**
 * Минимальная стоянка после остановки по виду торможения.
 * Грузовой поезд: ступень 1,5 / 2 мин; полное служебное 2 / 3,5 мин (равнинный / горный профиль);
 * экстренное: до 100 осей 4 мин, больше 100 осей 6 мин.
 * Пассажирский поезд: ступень или полное служебное 1 / 2 мин (до 20 вагонов / больше 20);
 * экстренное: до 20 вагонов 4 мин, больше 20 вагонов 6 мин.
 * При морозе время выдержки увеличивают в 1,5 раза.
 */
export function minStopMinutes(input: {
  braking: StopBraking;
  kind: StopTrainKind;
  profile: StopTrackProfile;
  trainLength: string;
  cold: boolean;
}): StopNorm | null {
  if (!input.braking) return null;

  const rawLen = input.trainLength.trim().replace(",", ".");
  const len = rawLen === "" ? NaN : Number(rawLen);
  const hasLen = Number.isFinite(len) && len > 0;

  let base: number;
  let title: string;
  let reason: string;
  let note = "";

  if (input.kind === "passenger") {
    const long = hasLen && len > 20;
    const size = long ? "больше 20 вагонов" : "до 20 вагонов";
    if (input.braking === "emergency") {
      base = long ? 6 : 4;
      title = `Экстренное · пассажирский поезд · ${size}`;
      reason =
        "после экстренного торможения тормоза отпускают и выдерживают стоянку, чтобы они отпустили полностью: 4 мин до 20 вагонов, 6 мин больше 20 вагонов";
    } else {
      base = long ? 2 : 1;
      title = `${input.braking === "full" ? "Полное служебное" : "Частичное служебное"} · пассажирский поезд · ${size}`;
      reason =
        "после ступени или полного служебного торможения тормоза должны отпустить полностью: 1 мин до 20 вагонов, 2 мин больше 20 вагонов";
    }
    if (!hasLen) note = "Длина поезда не указана — беру меньшую норму (до 20 вагонов).";
  } else {
    const mountain = input.profile === "mountain";
    const profile = mountain ? "горный профиль" : "равнинный профиль";
    if (input.braking === "emergency") {
      const heavy = hasLen && len > 25;
      base = heavy ? 6 : 4;
      title = `Экстренное · грузовой поезд · ${heavy ? "больше 100 осей" : "до 100 осей"}`;
      reason =
        "после экстренного торможения тормоза отпускают и выдерживают стоянку, чтобы они отпустили полностью: 4 мин до 100 осей, 6 мин больше 100 осей";
      if (!hasLen) note = "Длина поезда не указана — беру меньшую норму (до 100 осей). Больше 25 усл. ваг. — это примерно больше 100 осей.";
      else if (heavy) note = "Больше 100 осей — это примерно больше 25 усл. ваг.";
    } else if (input.braking === "partial") {
      base = mountain ? 2 : 1.5;
      title = `Частичное служебное (ступень) · грузовой поезд · ${profile}`;
      reason = "после ступени тормоза должны отпустить полностью: 1,5 мин на равнинном профиле, 2 мин на горном";
    } else {
      base = mountain ? 3.5 : 2;
      title = `Полное служебное · грузовой поезд · ${profile}`;
      reason =
        "после полного служебного торможения тормоза должны отпустить полностью: 2 мин на равнинном профиле, 3,5 мин на горном";
    }
  }

  const minutes = input.cold ? Math.ceil(base * 1.5 * 2) / 2 : base;
  if (input.cold) {
    const coldText = `Мороз: время выдержки увеличено в 1,5 раза (${formatStopMinutes(base)} × 1,5).`;
    note = note ? `${note} ${coldText}` : coldText;
  }

  return {
    minutes,
    base,
    title,
    reason: `Почему: ${reason}. Отсчёт — от перевода крана машиниста в отпуск до начала движения.`,
    note,
  };
}
