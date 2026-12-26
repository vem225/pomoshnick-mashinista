/**
 * Локальное хранилище приложения.
 * Данные лежат на устройстве и работают без интернета.
 * Ключи имеют общий префикс, чтобы их можно было отличить от чужих данных.
 */

const PREFIX = "pm:";
export const STORAGE_ERROR_EVENT = "pm-storage-error";
/** Событие: данные приложения изменились (нужно для облачной синхронизации). */
export const LOCAL_CHANGE_EVENT = "pm-local-change";

/** Уникальный идентификатор с запасным вариантом, если crypto.randomUUID недоступен. */
export function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // например, на странице без защищённого соединения
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadData<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveData<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(LOCAL_CHANGE_EVENT));
    return true;
  } catch {
    window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT));
    return false;
  }
}

/** Примерный объём занятых данных, в байтах. */
export function usedBytes(): number {
  let total = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(PREFIX)) continue;
    total += key.length + (localStorage.getItem(key)?.length ?? 0);
  }
  return total;
}
