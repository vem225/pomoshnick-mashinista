/** Группировка сценариев ПЗВ по станциям для удобного выбора. */
export type NormScenarioGroup = {
  station: string;
  scenarios: string[];
};

const STATION_ORDER = ["Рыбное", "Бекасово", "Орехово"];

/** Норма на станционных путях: фиксированные 8 минут. */
export const ON_TRACKS_MINUTES = 8;
export const ON_TRACKS_GROUP = "На станционных путях";
export const ON_TRACKS_ACCEPTANCE = "Приёмка на станционных путях (8 минут)";
export const ON_TRACKS_SURRENDER = "Сдача на станционных путях (8 минут)";

/** Добавить в конец списка группу «На станционных путях». */
export function withOnTracksGroup(groups: NormScenarioGroup[], scenario: string): NormScenarioGroup[] {
  return [...groups, { station: ON_TRACKS_GROUP, scenarios: [scenario] }];
}

export function groupNormScenarios(
  norms: Array<{ scenario: string; station: string }>,
): NormScenarioGroup[] {
  const map = new Map<string, Set<string>>();
  for (const n of norms) {
    let set = map.get(n.station);
    if (!set) {
      set = new Set<string>();
      map.set(n.station, set);
    }
    set.add(n.scenario);
  }
  const stations = Array.from(map.keys()).sort((a, b) => {
    const ia = STATION_ORDER.indexOf(a);
    const ib = STATION_ORDER.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? STATION_ORDER.length : ia) - (ib < 0 ? STATION_ORDER.length : ib);
    return a.localeCompare(b, "ru");
  });
  return stations.map((station) => ({
    station,
    scenarios: Array.from(map.get(station) ?? []).sort((a, b) => a.localeCompare(b, "ru")),
  }));
}
