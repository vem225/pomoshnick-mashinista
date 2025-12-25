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
  accent: "amber",
  fontSize: "medium",
  fontFamily: "geist",
};

const KEY = "appearance";

export function loadAppearance(): Appearance {
  const raw = loadData<Partial<Appearance>>(KEY, {});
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
