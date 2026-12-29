/**
 * Импорт «Выписки допускаемых скоростей движения» из PDF.
 * Документ состоит из разделов-маршрутов («Рыбное — Перово» и т. п.).
 * Внутри раздела — перегоны (путь, скорость, ограничения) и станции
 * (ограничения станции, маркеры «Н – 20 км/ч», скорости вида «80/40»).
 * Пробы тормозов берутся из строк вида «145,5 пт 60 км/ч – 859 м».
 */

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type BrakeTest = {
  km: string;
  ord: number;
  rows: { speed: string; dist: string }[];
};

export type SpeedLeg = {
  type: "leg";
  title: string;
  track: string;
  speed: string;
  notes: string[];
  ord: number;
};

export type SpeedStation = {
  type: "station";
  name: string;
  km: string;
  speed: string;
  markers: string[];
  notes: string[];
  ord: number;
};

export type SpeedEntry = SpeedLeg | SpeedStation;

export type SpeedSection = {
  title: string;
  entries: SpeedEntry[];
  brakes: BrakeTest[];
};

export type SpeedDoc = { sections: SpeedSection[]; pages: number };

export type RouteClip = { section: SpeedSection; from: number; to: number };

type Cell = { x: number; s: string };
type Page = { page: number; rows: { y: number; cells: Cell[] }[] };

type RawRow = {
  page: number;
  y: number;
  coord: number;
  left: string[];
  mid: string[];
  col3: string[];
  right: string[];
};

type RawSection = { title: string; page: number; raw: RawRow[] };

type AnchorStation = {
  kind: "station";
  name: string;
  km: string;
  speed: string;
  notes: string[];
  markers: string[];
  ord: number;
  coord: number;
};

type AnchorLeg = {
  kind: "leg";
  title: string;
  track: string;
  speed: string;
  notes: string[];
  ord: number;
  coord: number;
};

type Anchor = AnchorStation | AnchorLeg;

const HEADER_RE =
  /Электронная подпись|№МСК|Выписка допускаемых|Типовая выписка|эксплуатационного локомотивного/i;
const EMPTY_RE = /пор\.?\s*ваг|порожн|пор\.?\s*цист/i;
const LOADED_RE = /груж[её]н/i;
const PT_RE = /(?:^|[^А-Яа-яЁёA-Za-z])пт(?=$|[^А-Яа-яЁёA-Za-z])/i;
const MARKER_RE = /^[А-ЯЁA-Z][\wА-Яа-яЁё0-9№.]*\s*[–—-]\s*\d+\s*км\/ч/i;

function compact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Аккуратные пробелы в единицах: «25км/ч» → «25 км/ч», «159км» → «159 км». */
function cleanText(text: string): string {
  let s = compact(text);
  s = s.replace(/(\d)\s*км\/ч/gi, "$1 км/ч");
  s = s.replace(/(\d)\s*км(?![а-яё])/gi, "$1 км");
  s = s.replace(/(\d)\s*км\s*пк\s*(\d+)/gi, "$1 км пк$2");
  s = s.replace(/груженым/gi, "гружёным");
  return s.trim();
}

/** Похоже ли на название раздела-маршрута. */
function isRouteTitle(text: string): boolean {
  const t = compact(text);
  if (t.length < 5 || t.length > 80) return false;
  if (
    /км\/ч|(^|[^А-Яа-яЁёA-Za-z])пт(?:$|[^А-Яа-яЁёA-Za-z])|путь|пути|соед|стр\.|ветв|парк|№|\(|\)|^[-–\d]|;|\.$|отпр|приб|с\/д/i.test(
      t,
    )
  ) {
    return false;
  }
  return /[А-Яа-яЁё]/.test(t) && /[-–—]/.test(t);
}

/** Название перегона: два названия через тире. */
function isLegText(text: string): boolean {
  const t = compact(text);
  if (t.length < 4 || t.length > 75) return false;
  if (
    /км\/ч|(?:^|[^А-Яа-яЁёA-Za-z])пт(?:$|[^А-Яа-яЁёA-Za-z])|стр\.|с\/д|отпр|приб|парк|соед|ветв|путь|\bпути\b|№|;|^[-–—]|\(|\)/i.test(
      t,
    )
  ) {
    return false;
  }
  if (!/^[А-ЯЁ0-9]/.test(t)) return false;
  const m = /^(.+?)\s*[-–—]\s*(.+)$/.exec(t);
  if (!m) return false;
  const a = m[1].trim();
  const b = m[2].trim();
  if (!/[А-Яа-яЁё]{2}/.test(a) || !/[А-Яа-яЁё]{2}/.test(b)) return false;
  return true;
}

/** Название станции в средней колонке (не примечание и не перегон). */
function isStationName(text: string): boolean {
  const t = compact(text);
  if (!t || t.length > 40) return false;
  if (
    /км\/ч|(?:^|[^А-Яа-яЁёA-Za-z])пт(?:$|[^А-Яа-яЁёA-Za-z])|соед|стр\.|ветв|^[-–—]|с\/д|отпр|приб|^[А-ЯЁ]{1,3}\d*\s*[-–]/i.test(
      t,
    )
  ) {
    return false;
  }
  if (/(^|\s)(путь|пути)(\s|$|\d)/i.test(t) && !/^Бекасово\s+парк/.test(t)) return false;
  if (/\bпарк\b/i.test(t) && !/^[А-ЯЁ][а-яё]+\s+парк/i.test(t)) return false;
  if (!/^[А-ЯЁ0-9]/.test(t)) return false;
  // «Фруктовая - Подлипки» — перегон, а не станция.
  if (/^[А-ЯЁ][а-яё]+(?:\s+[А-ЯЁа-яё]+)*\s*[-–—]\s*[А-ЯЁ]/.test(t)) return false;
  if (/^\d+\/\d+/.test(t)) return false;
  return true;
}

/** Сделать название перегона аккуратным: «Рыбное-Дивово» → «Рыбное — Дивово». */
function normLegTitle(text: string): string {
  let s = cleanText(text);
  // Тире с пробелами — разделитель.
  s = s.replace(/\s*[-–—]\s+/g, " — ").replace(/\s+[-–—]\s*/g, " — ");
  // «Бекасово-М-Кресты»: «Бекасово-М» — станция, тире после неё — разделитель.
  s = s.replace(/([А-Яа-яЁё])-([А-ЯЁ])-([А-ЯЁ][а-яё])/g, "$1-$2 — $3");
  // Буква-буква без пробелов: «Рыбное-Дивово», но не «Перово-4» и не «Люберцы-1».
  s = s.replace(/([А-Яа-яЁё])[-–—](?=[А-ЯЁ][А-Яа-яЁё/]+)/g, "$1 — ");
  // «Кубинка-1-Акулово».
  s = s.replace(/(\d)[-–—](?=[А-ЯЁ][а-яё])/g, "$1 — ");
  s = s.replace(/\s+(\d+)$/, "");
  return s.replace(/\s+/g, " ").trim();
}

/** Границы правой колонки ограничений зависят от разметки страницы. */
function rightStartForPage(pg: Page): number {
  const xs: number[] = [];
  for (const r of pg.rows) {
    for (const c of r.cells) {
      const s = c.s.trim();
      if (
        c.x >= 220 &&
        /км\/ч|с\/д|стр\.|парк|отпр\.|приб\.|соед|пор\.ваг|груж|км\s*пк|пк\s*\d|\d\s*км|Съезд/i.test(s) &&
        !/^[\d/]+$/.test(s)
      ) {
        xs.push(c.x);
      }
    }
  }
  return xs.length > 0 ? Math.min(...xs) : 324;
}

/** Прочитать строки PDF по страницам: каждая логическая строка — ячейки с координатами. */
export async function readPdfRows(data: ArrayBuffer): Promise<{ pages: Page[]; count: number }> {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    disableFontFace: true,
  }).promise;
  const pages: Page[] = [];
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
    const rows = [...map.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([y, cells]) => ({ y, cells: cells.slice().sort((a, b) => a.x - b.x) }));
    pages.push({ page: p, rows });
  }
  return { pages, count: doc.numPages };
}

function extractBrakeKm(t: string): string | null {
  if (!PT_RE.test(t)) return null;
  const m = /^(\d+(?:[,.]\d+)?)\b/.exec(t.trim());
  return m ? m[1] : null;
}

function dedupe(list: string[]): string[] {
  const out: string[] = [];
  for (const x of list) {
    if (x && !out.includes(x)) out.push(x);
  }
  return out;
}

function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/«|»|"|“|”/g, "")
    .replace(/\s+/g, " ")
    .replace(/\./g, "")
    .trim();
}

function isStationNote(n: string): boolean {
  return (
    /(^|\s)(с\/д|стр\.|отпр|приб|парк|Съезд|Боковое|петлевой|бок\.?\s*напр)/i.test(n) ||
    /(^|\s)(путь|пути)\b/i.test(n) ||
    /\bветк[аи]\b/i.test(n)
  );
}

function isLegNote(n: string): boolean {
  return (
    /ветв[ьи]\s*№|ветк[аи]\s*№/i.test(n) ||
    /\d+\s*км[^;]{0,30}[-–—]|\d+\s*км\s*пк|\d+\s*км(?!\s*\/\s*ч)\b/i.test(n)
  );
}

/** Разделить поток ячеек на разделы и колонки. */
function splitSections(pages: Page[]): RawSection[] {
  const sections: RawSection[] = [];
  let cur: RawSection | null = null;
  for (const pg of pages) {
    const rightStart = rightStartForPage(pg);
    const col3Start = rightStart - 58;
    for (const r of pg.rows) {
      const cells = r.cells.map((c) => ({ x: c.x, s: compact(c.s) })).filter((c) => c.s);
      if (cells.length === 0) continue;
      if (HEADER_RE.test(cells.map((c) => c.s).join(" "))) continue;
      if (r.y < 40) continue;
      if (cells.length === 1 && cells[0].x >= 180 && cells[0].x < rightStart - 10 && isRouteTitle(cells[0].s)) {
        cur = {
          title: compact(cells[0].s.replace(/\s*[-–—]\s*/g, " — ")),
          page: pg.page,
          raw: [],
        };
        sections.push(cur);
        continue;
      }
      if (!cur) continue;
      const left = cells.filter((c) => c.x < 80);
      const mid = cells.filter((c) => c.x >= 80 && c.x < col3Start);
      const col3 = cells.filter((c) => c.x >= col3Start && c.x < rightStart);
      const right = cells.filter((c) => c.x >= rightStart);
      cur.raw.push({
        page: pg.page,
        y: r.y,
        coord: pg.page * 1000 + (800 - r.y),
        left: left.map((c) => c.s),
        mid: mid.map((c) => c.s),
        col3: col3.map((c) => c.s),
        right: right.map((c) => c.s),
      });
    }
  }
  return sections;
}

/** Разобрать один раздел: перегоны, станции, ограничения и пробы тормозов. */
function parseSection(sec: RawSection): SpeedSection {
  const anchors: Anchor[] = [];
  const marks: { text: string; coord: number }[] = [];
  const leftNums: { text: string; coord: number }[] = [];
  const leftSpeeds: { text: string; coord: number }[] = [];
  const col3nums: { text: string; coord: number }[] = [];
  const col3tracks: { text: string; coord: number }[] = [];
  const brakes: BrakeTest[] = [];
  const rawNotes: { text: string; coord: number; ord: number }[] = [];

  for (let idx = 0; idx < sec.raw.length; idx++) {
    const row = sec.raw[idx];
    let rowKind: "leg" | "station" | null = null;
    let rowAnchor: Anchor | null = null;

    // Пробы тормозов и маркеры станций — в средней колонке.
    const midOther: string[] = [];
    for (const t of row.mid) {
      if (PT_RE.test(t)) {
        const km = extractBrakeKm(t);
        if (km) {
          const speed = /(\d+(?:[,.]\d+)?)\s*км\/ч/i.exec(t)?.[1] ?? "";
          const dist = /(\d+(?:[,.]\d+)?)\s*м(?:\s|$)/i.exec(t)?.[1] ?? "";
          const row = speed || dist ? { speed, dist } : null;
          const exist = brakes.find((b) => b.km === km);
          if (exist) {
            if (row && !exist.rows.some((r) => r.speed === row.speed && r.dist === row.dist)) {
              exist.rows.push(row);
            }
          } else {
            brakes.push({ km, ord: idx, rows: row ? [row] : [] });
          }
        }
        continue;
      }
      if (MARKER_RE.test(t)) {
        marks.push({ text: cleanText(t), coord: row.coord });
        continue;
      }
      midOther.push(t);
    }
    const midText = compact(midOther.join(" "));
    if (midText) {
      if (isLegText(midText)) {
        const leg: AnchorLeg = {
          kind: "leg",
          title: normLegTitle(midText),
          track: "",
          speed: "",
          notes: [],
          ord: idx,
          coord: row.coord,
        };
        anchors.push(leg);
        rowKind = "leg";
        rowAnchor = leg;
      } else if (isStationName(midText)) {
        const st: AnchorStation = {
          kind: "station",
          name: cleanText(midText),
          km: "",
          speed: "",
          notes: [],
          markers: [],
          ord: idx,
          coord: row.coord,
        };
        anchors.push(st);
        rowKind = "station";
        rowAnchor = st;
      }
    }

    // Левая колонка: километр станции или постоянная скорость перегона.
    for (const t of row.left) {
      const s = cleanText(t);
      if (/^\d+(?:\/\d+)*\s*км\/ч$/i.test(s)) {
        leftSpeeds.push({ text: s, coord: row.coord });
      } else if (/^\d+(?:[,.]\d+)?$/.test(s)) {
        if (rowKind === "station" && rowAnchor && rowAnchor.kind === "station") rowAnchor.km = s;
        else leftNums.push({ text: s, coord: row.coord });
      } else if (/^\d+(?:[,.]\d+)?\s*км$/i.test(s)) {
        if (rowKind === "station" && rowAnchor && rowAnchor.kind === "station") {
          rowAnchor.km = s.replace(/\s*км$/i, "");
        }
      }
    }

    // Третья колонка: скорость станции или путь перегона.
    const hasTrack = row.col3.some((t) => /путь|ветв|ветк|однопутка/i.test(t));
    for (const t of row.col3) {
      const s = cleanText(t);
      if (/путь|ветв|ветк|однопутка/i.test(s)) {
        col3tracks.push({ text: s, coord: row.coord });
      } else if (/^\d+(?:\/\d+)*$/.test(s) && !hasTrack) {
        col3nums.push({ text: s, coord: row.coord });
      }
    }

    // Правая колонка: ограничения.
    if (row.right.length > 0) {
      rawNotes.push({ text: compact(row.right.join(" ")), coord: row.coord, ord: idx });
    }
  }

  // Склеить разорванные переносом строки ограничения в целые фразы.
  const notes: { text: string; coord: number }[] = [];
  for (const frag of rawNotes) {
    const f = frag.text;
    const buf = notes[notes.length - 1];
    let isNew = true;
    if (buf) {
      const prev = buf.text;
      const prevDone = /км\/ч\s*[.;]?\s*$/i.test(prev);
      const fLow = /^[а-яё]/.test(f);
      if (/^(путь|пути|с\/д|стр\.)\s/i.test(f)) isNew = true;
      else if (!prevDone && fLow) isNew = false;
      else if (!prevDone && !/^[-–—]/.test(f) && !/^\d+\s*км/i.test(f) && !/^[А-ЯЁ]/.test(f)) isNew = false;
      else isNew = true;
    }
    if (isNew) notes.push({ text: f, coord: frag.coord });
    else buf.text = compact(`${buf.text} ${f}`);
  }

  const stationAnchors = anchors.filter((a): a is AnchorStation => a.kind === "station");
  const legAnchors = anchors.filter((a): a is AnchorLeg => a.kind === "leg");
  const nearest = <T extends { coord: number }>(arr: T[], coord: number): { a: T; d: number } | null => {
    let best: T | null = null;
    let bd = Infinity;
    for (const a of arr) {
      const d = Math.abs(a.coord - coord);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best ? { a: best, d: bd } : null;
  };

  // Маркеры вида «Н – 20 км/ч» — к ближайшей станции.
  for (const m of marks) {
    const n = nearest(stationAnchors, m.coord);
    if (n) n.a.markers.push(m.text);
  }
  // Километр станции может стоять на следующей строке.
  for (const ln of leftNums) {
    const n = nearest(stationAnchors, ln.coord);
    if (n && n.d <= 16 && !n.a.km) n.a.km = ln.text;
  }
  // Постоянные скорости перегонов.
  for (const ls of leftSpeeds) {
    const n = nearest(legAnchors, ls.coord);
    if (n && n.d <= 45 && !n.a.speed) n.a.speed = ls.text;
  }
  // Скорости станций («80/40»).
  for (const c of col3nums) {
    const n = nearest(stationAnchors, c.coord);
    if (n && n.d <= 30 && !n.a.speed) n.a.speed = c.text;
  }
  // Пути и ветви перегонов.
  for (const c of col3tracks) {
    const n = nearest(legAnchors, c.coord);
    if (n && n.d <= 45 && !n.a.track) n.a.track = c.text;
  }

  // Ограничения — к перегону или станции.
  for (const nt of notes) {
    const ns = nearest(stationAnchors, nt.coord);
    const nl = nearest(legAnchors, nt.coord);
    const cleanNote = cleanText(nt.text).replace(/[;\s]+$/, "");

    const matchStationByName = (): AnchorStation | null => {
      const low = normName(nt.text).replace(/^[-–—\s]+/, "");
      let best: AnchorStation | null = null;
      let bd = Infinity;
      for (const st of stationAnchors) {
        const nm = normName(st.name);
        const first = nm.split(" ")[0];
        if (low.startsWith(`${nm} `) || low === nm || low.startsWith(`${first} `)) {
          const d = Math.abs(st.coord - nt.coord);
          if (d < bd) {
            bd = d;
            best = st;
          }
        }
      }
      return best;
    };

    let target: Anchor | null = null;
    if (ns && ns.d <= 8 && (!nl || ns.d < nl.d)) target = ns.a;
    else if (isLegNote(nt.text) && nl) target = nl.a;
    else {
      const byName = matchStationByName();
      if (byName) target = byName;
      else if (isStationNote(nt.text) && ns) target = ns.a;
      else target = !nl || (ns && ns.d <= nl.d) ? (ns?.a ?? null) : nl.a;
    }
    if (target) target.notes.push(cleanNote);
  }

  const entries: SpeedEntry[] = anchors
    .map((a): SpeedEntry => {
      if (a.kind === "station") {
        return {
          type: "station",
          name: a.name,
          km: a.km,
          speed: a.speed,
          markers: dedupe(a.markers),
          notes: dedupe(a.notes),
          ord: a.ord,
        };
      }
      return {
        type: "leg",
        title: a.title,
        track: a.track,
        speed: a.speed,
        notes: dedupe(a.notes),
        ord: a.ord,
      };
    })
    .sort((a, b) => a.ord - b.ord);
  brakes.sort((a, b) => a.ord - b.ord);
  return { title: sec.title, entries, brakes };
}

/** Прочитать PDF выписки и разобрать на разделы. */
export async function parseSpeedPdf(data: ArrayBuffer): Promise<SpeedDoc> {
  const { pages, count } = await readPdfRows(data);
  const sections = splitSections(pages).map(parseSection);
  if (sections.length === 0) {
    throw new Error(
      "В файле не найдены разделы выписки скоростей. Проверьте, что это PDF «Выписки допускаемых скоростей».",
    );
  }
  return { sections, pages: count };
}

/** Оставить часть ограничения по галке «Есть порожние вагоны». */
function keepPart(part: string, emptyWagons: boolean): boolean {
  const empty = EMPTY_RE.test(part);
  const loaded = LOADED_RE.test(part);
  if (emptyWagons) return !(loaded && !empty);
  return !empty;
}

/** Привести диапазон километров к виду «159 км пк4–154 км пк4». */
function cleanRange(range: string): string {
  let s = cleanText(range);
  s = s.replace(
    /(\d)\s*км\s*пк\s*(\d+)\s*[-–—]\s*(\d+)\s*км\s*пк\s*(\d+)/gi,
    "$1 км пк$2–$3 км пк$4",
  );
  s = s.replace(/(\d+)\s*км\s*пк\s*(\d+)\s*[-–—]\s*(\d+)\s*[-–—]\s*(\d+)/gi, "$1 км пк $2–$3-$4");
  return s;
}

function formatLeg(leg: SpeedLeg, emptyWagons: boolean): string {
  const head = [leg.track, leg.speed].filter(Boolean).join(", ");
  const groups: { range: string; parts: string[] }[] = [];
  const plain: string[] = [];
  for (const n of leg.notes) {
    const m = /^(.+?)\s*[-–—]\s*(\d+(?:[,.]\d+)?\s*км\/ч.*)$/.exec(n);
    if (m) {
      const range = cleanRange(m[1]);
      const sp = m[2].trim();
      let g = groups.find((x) => x.range === range);
      if (!g) {
        g = { range, parts: [] };
        groups.push(g);
      }
      if (!g.parts.includes(sp)) g.parts.push(sp);
    } else {
      plain.push(n);
    }
  }
  const chunks: string[] = [];
  for (const g of groups) {
    const parts = g.parts.filter((p) => keepPart(p, emptyWagons));
    if (parts.length > 0) chunks.push(`${g.range}: ${parts.join(", ")}`);
  }
  for (const p of plain) {
    if (keepPart(p, emptyWagons)) chunks.push(p);
  }
  const tail = chunks.join("; ");
  return `${leg.title}${head ? `: ${head}` : ""}${tail ? `; ${tail}` : ""}`;
}

function formatStation(st: SpeedStation, emptyWagons: boolean): string {
  const notes = st.notes.filter((n) => keepPart(n, emptyWagons));
  const tail: string[] = [];
  const parts: string[] = [];
  if (notes.length > 0) parts.push(notes.join("; "));
  if (st.markers.length > 0) parts.push(st.markers.join(", "));
  if (parts.length > 0) tail.push(parts.join("; "));
  if (st.speed) tail.push(st.speed);
  return `Станция ${st.name}${tail.length > 0 ? `: ${tail.join("; ")}` : ""}`;
}

/** Полная строка пробы тормозов (так она хранится в группе). */
function formatBrakeFull(b: BrakeTest): string {
  const parts = b.rows.map((r) =>
    [r.speed ? `${r.speed} км/ч` : "", r.dist ? `${r.dist} м` : ""].filter(Boolean).join(" – "),
  );
  return `${b.km} км — ПТ${parts.length > 0 ? `: ${parts.join("; ")}` : ""}`;
}

const BRAKE_FULL_RE = /^(\d+(?:[,.]\d+)?)\s*км\s*[—–-]\s*ПТ(?::\s*(.*))?$/i;

/** Короткая строка пробы тормозов для переноса в поле: «145,5 км ПТ — 60/50/40 км/ч». */
export function compactBrakeLine(line: string): string {
  const m = BRAKE_FULL_RE.exec(line.trim());
  if (!m) return line.trim();
  const speeds: string[] = [];
  const re = /(\d+(?:[,.]\d+)?)\s*км\/ч/g;
  let sm: RegExpExecArray | null;
  while ((sm = re.exec(m[2] ?? "")) !== null) {
    if (!speeds.includes(sm[1])) speeds.push(sm[1]);
  }
  return `${m[1]} км ПТ${speeds.length > 0 ? ` — ${speeds.join("/")} км/ч` : ""}`;
}

/** Строки группы в коротком виде для поля «Ограничения и пробы». */
export function transferLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map(compactBrakeLine);
}

/** Строки раздела для поля «Ограничения и пробы»: пробы тормозов на своих местах по порядку. */
export function formatSectionLines(section: SpeedSection, emptyWagons: boolean): string[] {
  type Item = { ord: number; text: string; brake: boolean };
  const items: Item[] = [];
  for (const e of section.entries) {
    items.push({
      ord: e.ord,
      text: e.type === "leg" ? formatLeg(e, emptyWagons) : formatStation(e, emptyWagons),
      brake: false,
    });
  }
  const seen = new Set<string>();
  for (const b of section.brakes) {
    if (seen.has(b.km)) continue;
    seen.add(b.km);
    items.push({ ord: b.ord, text: formatBrakeFull(b), brake: true });
  }
  items.sort((a, b) => a.ord - b.ord);
  return items.map((i) => i.text);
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

function stationNames(sec: SpeedSection): string[] {
  return sec.entries.filter((e): e is SpeedStation => e.type === "station").map((e) => e.name);
}

/**
 * Подобрать разделы под маршрут поездки.
 * Идём по точкам маршрута: раздел даёт кусок от станции до станции.
 * Если в одном разделе маршрут заканчивается (поворот на другую ветку),
 * берём следующий раздел с продолжением — например, Рыбное-Бекасово:
 * сперва «Рыбное — Перово» до Воскресенска, затем «Воскресенск — Бекасово».
 */
export function selectRouteClips(sections: SpeedSection[], waypoints: string[]): RouteClip[] {
  const clips: RouteClip[] = [];
  let i = 0;
  let guard = 0;
  while (i < waypoints.length - 1 && guard++ < 30) {
    let best: { section: SpeedSection; from: number; to: number; lastWp: number } | null = null;
    for (const section of sections) {
      const names = stationNames(section);
      const from = names.findIndex((n) => stationMatches(n, waypoints[i]));
      if (from < 0) continue;
      let lastIdx = from;
      let lastWp = i;
      for (let w = i + 1; w < waypoints.length; w++) {
        let found = -1;
        for (let k = lastIdx + 1; k < names.length; k++) {
          if (stationMatches(names[k], waypoints[w])) {
            found = k;
            break;
          }
        }
        if (found >= 0) {
          lastIdx = found;
          lastWp = w;
        } else break;
      }
      if (lastWp > i || (i === waypoints.length - 2 && lastIdx > from)) {
        if (
          !best ||
          lastWp > best.lastWp ||
          (lastWp === best.lastWp && lastIdx - from > best.to - best.from)
        ) {
          best = { section, from, to: lastIdx, lastWp };
        }
      }
    }
    if (best) {
      clips.push({ section: best.section, from: best.from, to: best.to });
      i = best.lastWp;
      continue;
    }
    // Раздел стыка может не содержать станцию поворота: тогда берём его с начала.
    if (i === waypoints.length - 2) {
      let junction: { section: SpeedSection; to: number } | null = null;
      for (const section of sections) {
        const names = stationNames(section);
        const idx = names.findIndex((n) => stationMatches(n, waypoints[i + 1]));
        if (idx >= 0) {
          junction = { section, to: idx };
          break;
        }
      }
      if (junction) {
        clips.push({ section: junction.section, from: 0, to: junction.to });
        i = waypoints.length - 1;
        continue;
      }
    }
    i++;
  }
  return clips;
}

type ClippedSection = { entries: SpeedEntry[]; brakes: BrakeTest[] };

function clipSection(clip: RouteClip): ClippedSection {
  const stations = clip.section.entries.filter((e): e is SpeedStation => e.type === "station");
  const a = stations[clip.from];
  const b = stations[clip.to];
  if (!a || !b) return { entries: [], brakes: [] };
  return {
    entries: clip.section.entries.filter((e) => e.ord >= a.ord && e.ord <= b.ord),
    brakes: clip.section.brakes.filter((x) => x.ord >= a.ord && x.ord <= b.ord),
  };
}

/**
 * Готовая выписка по маршруту поездки.
 * lines — полный текст для группы, transferLines — короткий текст для поля.
 * Берётся только первая по ходу проба тормозов, на своём месте по порядку.
 */
export function clipsToLines(
  clips: RouteClip[],
  emptyWagons: boolean,
): { lines: string[]; transferLines: string[]; brakeKms: string[]; brakeLines: string[] } {
  type Item = { key: number; full: string; short: string; brake: boolean };
  const items: Item[] = [];
  const brakeKms: string[] = [];
  const brakeLines: string[] = [];
  const seen = new Set<string>();
  clips.forEach((clip, clipIdx) => {
    const { entries, brakes } = clipSection(clip);
    const base = clipIdx * 100000;
    for (const e of entries) {
      const text = e.type === "leg" ? formatLeg(e, emptyWagons) : formatStation(e, emptyWagons);
      items.push({ key: base + e.ord, full: text, short: text, brake: false });
    }
    for (const b of brakes) {
      if (seen.has(b.km)) continue;
      seen.add(b.km);
      brakeKms.push(b.km);
      const full = formatBrakeFull(b);
      const short = compactBrakeLine(full);
      brakeLines.push(short);
      items.push({ key: base + b.ord, full, short, brake: true });
    }
  });
  items.sort((a, b) => a.key - b.key);
  const firstBrake = items.findIndex((i) => i.brake);
  const kept = items.filter((it, idx) => !it.brake || idx === firstBrake);
  return {
    lines: kept.map((i) => i.full),
    transferLines: kept.map((i) => i.short),
    brakeKms,
    brakeLines,
  };
}

/** Уникальные километры проб тормозов раздела (для проверки без форматирования). */
export function sectionBrakeKms(section: SpeedSection): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of section.brakes) {
    if (!seen.has(b.km)) {
      seen.add(b.km);
      out.push(b.km);
    }
  }
  return out;
}
