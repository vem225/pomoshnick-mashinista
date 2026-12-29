/**
 * Справочник плеч и станций по пути.
 * Километраж — от Москвы (Казанский вокзал) по Рязанскому направлению МЖД.
 */

export type RouteStation = { name: string; km: number };

export type RouteTrack = { from: string; to: string; track: string };

export type RouteVariant = {
  id: string;
  title: string;
  stations: RouteStation[];
  /** Путь следования по участкам: от станции до станции. */
  tracks?: RouteTrack[];
};

export type Shoulder = {
  id: string;
  from: string;
  to: string;
  variants: RouteVariant[];
};

export const SHOULDERS: Shoulder[] = [
  {
    id: "rybnoe-bekasovo",
    from: "Рыбное",
    to: "Бекасово",
    variants: [
      {
        id: "voskresensk",
        title: "Через Воскресенск",
        stations: [
          { name: "Рыбное", km: 180.5 },
          { name: "Дивово", km: 169.8 },
          { name: "Алпатьево", km: 158.9 },
          { name: "Фруктовая", km: 152.9 },
          { name: "Подлипки", km: 145.8 },
          { name: "Луховицы", km: 136.6 },
          { name: "Щурово", km: 120.8 },
          { name: "Голутвин", km: 117.1 },
          { name: "Пески", km: 102 },
          { name: "Шиферная", km: 94 },
          { name: "Воскресенск", km: 89.8 },
        ],
        tracks: [
          { from: "Рыбное", to: "Шиферная", track: "1 путь" },
          { from: "Шиферная", to: "Малино", track: "2 путь" },
          { from: "Малино", to: "Бекасово", track: "2 путь" },
        ],
      },
      { id: "uzunovo", title: "Через Узуново", stations: [] },
    ],
  },
  {
    id: "rybnoe-orehovo",
    from: "Рыбное",
    to: "Орехово",
    // Пути и станции добавим позже.
    variants: [],
  },
];

/** Найти плечо по названиям станций отправления и назначения. */
export function findShoulder(from: string, to: string): Shoulder | null {
  const a = from.trim().toLowerCase();
  const b = to.trim().toLowerCase();
  if (!a || !b) return null;
  return (
    SHOULDERS.find(
      (s) => (s.from.toLowerCase() === a && s.to.toLowerCase() === b) || (s.from.toLowerCase() === b && s.to.toLowerCase() === a),
    ) ?? null
  );
}

/** Путь следования по плечу и пути: «Рыбное — Шиферная: 1 путь; ...». */
export function routeTrackText(from: string, to: string, routeVia: string): string {
  const shoulder = findShoulder(from, to);
  if (!shoulder) return "";
  const variant = shoulder.variants.find((v) => v.id === routeVia);
  if (!variant?.tracks || variant.tracks.length === 0) return "";
  return variant.tracks.map((t) => `${t.from} — ${t.to}: ${t.track}`).join("; ");
}

/** Километр в виде «180,5 км». */
export function formatKm(km: number): string {
  const text = Number.isInteger(km) ? String(km) : km.toFixed(1).replace(".", ",");
  return `${text} км`;
}
