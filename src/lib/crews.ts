import { loadData, newId, saveData } from "./storage";

/** Сохранённая локомотивная бригада: название, ТЧМ и ТЧМП (фамилия и табельный номер). */
export type Crew = {
  id: string;
  name: string;
  tchmName: string;
  tchmTab: string;
  tchmpName: string;
  tchmpTab: string;
  depot: string; // депо приписки бригады
  createdAt: string;
};

const KEY = "crews";

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function loadCrews(): Crew[] {
  const raw = loadData<unknown>(KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
    .map((c) => ({
      id: str(c.id) || newId(),
      name: str(c.name),
      tchmName: str(c.tchmName),
      // Старый формат: tchm/tchmp были только табельными номерами.
      tchmTab: str(c.tchmTab) || str(c.tchm),
      tchmpName: str(c.tchmpName),
      tchmpTab: str(c.tchmpTab) || str(c.tchmp),
      depot: str(c.depot),
      createdAt: str(c.createdAt) || new Date().toISOString(),
    }));
}

export function saveCrews(crews: Crew[]): boolean {
  return saveData(KEY, crews);
}

export function createCrew(
  name: string,
  tchmName: string,
  tchmTab: string,
  tchmpName: string,
  tchmpTab: string,
  depot: string = "",
): Crew {
  return {
    id: newId(),
    name: name.trim(),
    tchmName: tchmName.trim(),
    tchmTab: tchmTab.trim(),
    tchmpName: tchmpName.trim(),
    tchmpTab: tchmpTab.trim(),
    depot: depot.trim(),
    createdAt: new Date().toISOString(),
  };
}

export function crewPersonText(name: string, tab: string): string {
  return [name.trim(), tab.trim()].filter(Boolean).join(", ");
}
