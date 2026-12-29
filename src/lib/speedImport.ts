/**
 * Импорт «Выписки допускаемых скоростей движения» из PDF.
 * Документ: маршруты («Рыбное-Перово» и т. п.), внутри — станции, ограничения скорости,
 * разрешённые скорости и строки проб тормозов вида «145,5 пт 60 км/ч – 859 м».
 */

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type BrakeTest = { km: string; speed: number; meters: number; pos: number };

export type SpeedSection = {
  title: string;
  lines: string[]; // постоянные скорости и станционные ограничения
  brakeTests: BrakeTest[]; // пробы тормозов
  stations: string[]; // станции раздела по порядку
  stationPos: number[]; // положение станции в документе (для обрезки проб по маршруту)
};

export type SpeedDoc = { sections: SpeedSection[]; pages: number };

type Cell = { x: number; s: string };
type Row = { y: number; cells: Cell[] };

const HEADER_RE =
  /Электронная подпись|№МСК|Выписка допускаемых|Типовая выписка|эксплуатационного локомотивного/i;

const EMPTY_RE = /пор\.?\s*ваг|порожн|пор\.?\s*цист/i;
const LOADED_RE = /груж[её]н/i;

function compact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Похоже ли на название маршрута (заголовок раздела). */
function isRouteTitle(text: string): boolean {
  const t = compact(text);
  if (t.length < 5 || t.length > 80) return false;
  if (/км\/ч|\bпт\b|\bпуть\b|пути|соед|стр\.|ветв|парк|№|\(|\)|^[-–\d]|;|\.$|отпр|приб|с\/д/i.test(t)) {
    return false;
  }
  return /[А-Яа-яЁё]/.test(t) && /[-–—]/.test(t);
}

/** Аккуратные пробелы в единицах: «25км/ч» → «25 км/ч», «184км» → «184 км». */
function cleanLine(text: string): string {
  let t = compact(text);
  t = t.replace(/(\d)\s*км\/ч/gi, "$1 км/ч");
  t = t.replace(/(\d)\s*км(?![а-яё])/gi, "$1 км");
  return t.trim();
}

/** Станция по названию в средней колонке (не примечание и не маршрут). */
function isStationName(text: string): boolean {
  const t = compact(text);
  if (!t || t.length > 40) return false;
  if (/км\/ч|\bпт\b|соед|стр\.|путь|пути|ветв|парк|^[-–—]|с\/д|отпр|приб|^[А-ЯЁ]{1,3}\d*\s*[-–]/i.test(t)) {
    return false;
  }
  if (!/^[А-ЯЁ]/.test(t)) return false;
  // «Фруктовая - Подлипки» — маршрут, а не станция.
  if (/^[А-ЯЁ][а-яё]+(?:\s+[А-ЯЁа-яё]+)*\s*[-–—]\s*[А-ЯЁ]/.test(t)) return false;
  return true;
}

/** Привести строки PDF к виду: каждая логическая строка — ячейки по колонкам. */
export async function readPdfRows(data: ArrayBuffer): Promise<{ rows: Row[]; pages: number }> {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    disableFontFace: true,
  }).promise;
  const rows: Row[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const map = new Map<number, Cell[]>();
    for (const item of tc.items) {
      if (!("str" in item)) continue;
      const s = compact(String(item.str));
      if (!s) continue;
      const y = Math.round(item.transform[5] * 2) / 2;
      const x = item.transform[4];
      const list = map.get(y);
      if (list) list.push({ x, s });
      else map.set(y, [{ x, s }]);
    }
    const ys = [...map.keys()].sort((a, b) => b - a);
    for (const y of ys) {
      rows.push({ y, cells: (map.get(y) ?? []).sort((a, b) => a.x - b.x) });
    }
  }
  return { rows, pages: doc.numPages };
}

/** Разобрать строки PDF в разделы выписки. */
export function parseSpeedRows(rows: Row[]): SpeedSection[] {
  const sections: SpeedSection[] = [];
  let cur: SpeedSection | null = null;
  let order = 0;

  for (const row of rows) {
    order += 1;
    const cells = row.cells.filter((c) => c.s && c.s.trim());
    if (cells.length === 0) continue;
    if (HEADER_RE.test(cells.map((c) => c.s).join(" "))) continue;
    if (row.y < 40) continue;

    const left = cells.filter((c) => c.x < 85);
    const mid = cells.filter((c) => c.x >= 85 && c.x < 296);
    const right = cells.filter((c) => c.x >= 296);

    // Заголовок раздела: только средняя колонка, по центру, похож на маршрут.
    if (left.length === 0 && right.length === 0 && mid.length > 0) {
      const midText = compact(mid.map((c) => c.s).join(" "));
      if (mid[0].x >= 180 && isRouteTitle(midText)) {
        cur = {
          title: compact(midText.replace(/\s*[-–—]\s*/g, " — ")),
          lines: [],
          brakeTests: [],
          stations: [],
          stationPos: [],
        };
        sections.push(cur);
        continue;
      }
    }
    if (!cur) continue;

    // Пробы тормозов: «145,5 пт 60 км/ч – 859 м».
    const midRest: Cell[] = [];
    for (const c of mid) {
      const m = /^(\d+(?:[,.]\d+)?)\s*пт\s+(\d+)\s*км\/ч\s*[–—-]\s*(\d+)\s*м/i.exec(c.s.trim());
      if (m) {
        cur.brakeTests.push({ km: m[1], speed: Number(m[2]), meters: Number(m[3]), pos: order });
      } else {
        midRest.push(c);
      }
    }

    // Станции раздела (для поиска разделов по маршруту поездки).
    const isStationRow = left.length > 0 && /^\d+(?:[,.]\d+)?$/.test(left[0].s.trim());
    for (const c of midRest) {
      const t = compact(c.s);
      if (/^\d+(?:\/\d+)?$/.test(t)) continue;
      if (!isStationName(t)) continue;
      const lone = midRest.length === 1 && left.length === 0 && right.length === 0;
      if ((isStationRow || (lone && t.split(" ").length <= 4)) && !cur.stations.includes(t)) {
        cur.stations.push(t);
        cur.stationPos.push(order);
      }
    }

    const joinBand = (band: Cell[]) => compact(band.map((c) => c.s).join(" "));
    const leftText = joinBand(left);
    const midText = joinBand(midRest);
    const rightText = joinBand(right);
    if (!leftText && !midText && !rightText) continue;

    // Километр станции слева приклеиваем к названию без разделителя.
    const line =
      leftText && midText && /^\d+(?:[,.]\d+)?$/.test(leftText)
        ? cleanLine(`${leftText} ${midText}${rightText ? ` · ${rightText}` : ""}`)
        : cleanLine([leftText, midText, rightText].filter(Boolean).join(" · "));
    if (line && cur.lines[cur.lines.length - 1] !== line) cur.lines.push(line);
  }

  return sections;
}

/** Прочитать PDF выписки и разобрать на разделы. */
export async function parseSpeedPdf(data: ArrayBuffer): Promise<SpeedDoc> {
  const { rows, pages } = await readPdfRows(data);
  let sections = parseSpeedRows(rows);
  if (sections.length === 0) {
    throw new Error("В файле не найдены разделы выписки скоростей. Проверьте, что это PDF «Выписки допускаемых скоростей».");
  }
  sections = sections.map((s) => ({ ...s, title: s.title || "Без названия" }));
  return { sections, pages };
}

/**
 * Оставить строки по галке «Есть порожние вагоны».
 * Галка стоит — оставляем «пор.ваг.» и обычные строки, «гружёным» убираем.
 * Галки нет — убираем «пор.ваг.».
 */
export function filterSpeedLines(lines: string[], emptyWagons: boolean): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const empty = EMPTY_RE.test(line);
    const loaded = LOADED_RE.test(line);
    if (emptyWagons) {
      if (loaded && !empty) continue;
    } else if (empty) {
      continue;
    }
    if (!out.includes(line)) out.push(line);
  }
  return out;
}

/** Строка пробы тормозов для поля «Ограничения и пробы»: «145,5 км — ПТ 60 км/ч, 859 м». */
export function formatBrakeTest(test: BrakeTest): string {
  return `${test.km} км — ПТ ${test.speed} км/ч, ${test.meters} м`;
}

function normStation(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/«|»|"|“|”/g, "")
    .replace(/\s+/g, " ")
    .replace(/\./g, "")
    .trim();
}

/** Станция раздела совпадает с точкой маршрута? «Рыбное «А»» совпадает с «Рыбное». */
function stationMatches(station: string, waypoint: string): boolean {
  const a = normStation(station);
  const b = normStation(waypoint);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.startsWith(`${b} `) || b.startsWith(`${a} `)) return true;
  return false;
}

/** Порядок точек маршрута поездки: от станции отправления к станции назначения. */
export function tripWaypoints(input: {
  stretchFrom: string;
  stretchTo: string;
  routeStations: { name: string }[];
  stops: string[];
  departure: string;
  arrival: string;
}): string[] {
  const ordered = input.routeStations.map((s) => s.name);
  const fromKey = normStation(input.stretchFrom || input.stops[0] || input.departure || "");
  const toKey = normStation(input.stretchTo || input.arrival || "");
  if (ordered.length > 1) {
    const first = normStation(ordered[0]);
    const last = normStation(ordered[ordered.length - 1]);
    if (fromKey === last || toKey === first) ordered.reverse();
  }
  const raw = [
    input.departure || input.stretchFrom,
    input.stretchFrom,
    ...ordered,
    input.stretchTo,
    input.arrival,
    ...input.stops,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of raw) {
    const key = normStation(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out;
}

/** Разделы документа, которые проходят по маршруту поездки в нужном направлении. */
export function selectRouteSections<
  T extends { stations: string[]; stationPos: number[]; brakeTests: { pos: number }[] },
>(sections: T[], waypoints: string[]): T[] {
  const out: T[] = [];
  for (const section of sections) {
    const matched: { idx: number; pos: number }[] = [];
    section.stations.forEach((station, i) => {
      const idx = waypoints.findIndex((w) => stationMatches(station, w));
      if (idx >= 0) matched.push({ idx, pos: section.stationPos[i] ?? 0 });
    });
    if (matched.length >= 2 && matched[0].idx < matched[matched.length - 1].idx) {
      // Оставляем только пробы между первой и последней станцией маршрута в разделе.
      const startPos = matched[0].pos;
      const endPos = matched[matched.length - 1].pos;
      out.push({
        ...section,
        brakeTests: section.brakeTests.filter((b) => b.pos >= startPos && b.pos <= endPos),
      });
    }
  }
  return out;
}
