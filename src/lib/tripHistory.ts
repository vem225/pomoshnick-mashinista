import { loadData, saveData } from "./storage";
import { normalizeTrip, type Trip } from "./trips";

/** История изменений поездки: снимки для отмены и повтора. */
export type TripHistory = {
  past: Trip[];
  future: Trip[];
};

export type TripHistoryMap = Record<string, TripHistory>;

const KEY = "tripHistory";
export const HISTORY_LIMIT = 10;

export function loadTripHistory(): TripHistoryMap {
  const raw = loadData<unknown>(KEY, {});
  const map: TripHistoryMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return map;
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    map[id] = {
      past: Array.isArray(e.past) ? e.past.slice(-HISTORY_LIMIT).map(normalizeTrip) : [],
      future: Array.isArray(e.future) ? e.future.slice(0, HISTORY_LIMIT).map(normalizeTrip) : [],
    };
  }
  return map;
}

export function saveTripHistory(map: TripHistoryMap): boolean {
  return saveData(KEY, map);
}

export function removeTripHistory(id: string): void {
  const map = loadTripHistory();
  if (!(id in map)) return;
  delete map[id];
  saveTripHistory(map);
}
