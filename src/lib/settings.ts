import { loadData, saveData } from "./storage";

export type Theme = "dark" | "light";
export type AccentId = "amber" | "red" | "orange" | "green" | "teal" | "blue" | "purple" | "pink";
export type FontSize = "small" | "medium" | "large";
export type FontFamilyId = "system" | "geist" | "times" | "arial";

export type Appearance = {
  theme: Theme;
  accent: AccentId;
  fontSize: FontSize;
  fontFamily: FontFamilyId;
};

/** Акцентные цвета. color/onColor нужны для образца кнопки выбора. */
export const ACCENTS: { id: AccentId; label: string; color: string; onColor: string }[] = [
  { id: "amber", label: "Янтарный", color: "#f2b33d", onColor: "#1a1300" },
  { id: "red", label: "Красный", color: "#ff6b6b", onColor: "#2a0000" },
  { id: "orange", label: "Оранжевый", color: "#ff9159", onColor: "#2b1000" },
  { id: "green", label: "Зелёный", color: "#4ccf7c", onColor: "#05220f" },
  { id: "teal", label: "Бирюзовый", color: "#38c9c0", onColor: "#032220" },
  { id: "blue", label: "Синий", color: "#5aa7ff", onColor: "#04152b" },
  { id: "purple", label: "Фиолетовый", color: "#b58cff", onColor: "#16052e" },
  { id: "pink", label: "Розовый", color: "#ff7fb5", onColor: "#2b0014" },
];

export const FONT_SIZES: { id: FontSize; label: string }[] = [
  { id: "small", label: "Мелкий" },
  { id: "medium", label: "Средний" },
  { id: "large", label: "Крупный" },
];

/** Настоящее имя системного шрифта на устройстве. */
export function systemFontName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/i.test(ua)) return "Roboto";
  if (/Windows/i.test(ua)) return "Segoe UI";
  if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) return "San Francisco";
  return "Системный";
}

export const FONT_FAMILIES: { id: FontFamilyId; label: string }[] = [
  { id: "geist", label: "Geist" },
  { id: "system", label: systemFontName() },
  { id: "times", label: "Times New Roman" },
  { id: "arial", label: "Arial" },
];

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "dark",
  accent: "red",
  fontSize: "medium",
  fontFamily: "geist",
};

const KEY = "appearance";

export function loadAppearance(): Appearance {
  const stored = loadData<unknown>(KEY, {});
  const raw = (stored && typeof stored === "object" ? stored : {}) as Partial<Appearance>;
  const theme: Theme = raw.theme === "light" || raw.theme === "dark" ? raw.theme : DEFAULT_APPEARANCE.theme;
  const accent = ACCENTS.some((a) => a.id === raw.accent) ? (raw.accent as AccentId) : DEFAULT_APPEARANCE.accent;
  const fontSize: FontSize =
    raw.fontSize === "small" || raw.fontSize === "medium" || raw.fontSize === "large"
      ? raw.fontSize
      : DEFAULT_APPEARANCE.fontSize;
  const fontFamily = FONT_FAMILIES.some((f) => f.id === raw.fontFamily)
    ? (raw.fontFamily as FontFamilyId)
    : DEFAULT_APPEARANCE.fontFamily;
  return { theme, accent, fontSize, fontFamily };
}

export function saveAppearance(appearance: Appearance): boolean {
  return saveData(KEY, appearance);
}

/** Данные работника: раздел «Должность» и «Получение документов». */
export type DriverRole = "tchm" | "tchmp";
export type DriverProfile = {
  role: DriverRole;
  name: string; // фамилия
  tab: string; // табельный номер
  licenseNumber: string; // номер удостоверения
  depot: string; // депо приписки
};

export const DRIVER_ROLES: { id: DriverRole; label: string }[] = [
  { id: "tchm", label: "ТЧМ" },
  { id: "tchmp", label: "ТЧМП" },
];

const PROFILE_KEY = "driverProfile";

export function loadDriverProfile(): DriverProfile {
  const stored = loadData<unknown>(PROFILE_KEY, {});
  const raw = (stored && typeof stored === "object" ? stored : {}) as Partial<DriverProfile>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    role: raw.role === "tchmp" ? "tchmp" : "tchm",
    name: str(raw.name),
    tab: str(raw.tab),
    licenseNumber: str(raw.licenseNumber),
    depot: str(raw.depot),
  };
}

export function saveDriverProfile(profile: DriverProfile): boolean {
  return saveData(PROFILE_KEY, profile);
}

/** Первый запуск: экран с предложением заполнить «Должность» и «Заработок». */
const ONBOARDING_KEY = "onboarding";

export function loadOnboardingDone(): boolean {
  const stored = loadData<unknown>(ONBOARDING_KEY, {});
  const raw = (stored && typeof stored === "object" ? stored : {}) as { done?: boolean };
  if (raw.done === true) return true;
  // Если у пользователя уже есть данные (обновление со старой версии), экран не показываем.
  const hasProfile = loadData<Record<string, unknown> | null>(PROFILE_KEY, null) !== null;
  const hasEarnings = loadData<Record<string, unknown> | null>("earnings", null) !== null;
  return hasProfile || hasEarnings;
}

export function saveOnboardingDone(): boolean {
  return saveData(ONBOARDING_KEY, { done: true });
}

/** Применить оформление ко всему документу. */
export function applyAppearance(a: Appearance): void {
  const root = document.documentElement;
  root.dataset.theme = a.theme;
  root.dataset.accent = a.accent;
  root.dataset.font = a.fontSize;
  root.dataset.fontFamily = a.fontFamily;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", a.theme === "light" ? "#f2f4f8" : "#12161c");
}
