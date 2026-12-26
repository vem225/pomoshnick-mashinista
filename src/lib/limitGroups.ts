import { loadData, newId, saveData } from "./storage";

/**
 * Группа постоянных ограничений скорости.
 * Пользователь сам собирает группы: название и текст, обычно по одному ограничению в строке.
 */
export type LimitGroup = {
  id: string;
  name: string;
  text: string;
  createdAt: string;
  updatedAt: string;
};

export const LIMIT_GROUP_NAME_MAX = 120;
export const LIMIT_GROUP_TEXT_MAX = 20000;

const KEY = "limitGroups";

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function loadLimitGroups(): LimitGroup[] {
  const raw = loadData<unknown>(KEY, []);
  if (!Array.isArray(raw)) return [];
  const now = new Date().toISOString();
  return raw
    .filter((g): g is Record<string, unknown> => Boolean(g) && typeof g === "object")
    .map((g) => ({
      id: str(g.id) || newId(),
      name: str(g.name).slice(0, LIMIT_GROUP_NAME_MAX) || "Без названия",
      text: str(g.text).slice(0, LIMIT_GROUP_TEXT_MAX),
      createdAt: str(g.createdAt) || now,
      updatedAt: str(g.updatedAt) || str(g.createdAt) || now,
    }));
}

export function saveLimitGroups(groups: LimitGroup[]): boolean {
  return saveData(KEY, groups);
}

export function createLimitGroup(name: string, text: string): LimitGroup {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: name.trim().slice(0, LIMIT_GROUP_NAME_MAX),
    text: text.trim().slice(0, LIMIT_GROUP_TEXT_MAX),
    createdAt: now,
    updatedAt: now,
  };
}
