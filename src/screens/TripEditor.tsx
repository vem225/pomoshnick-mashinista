import { useEffect, useRef, useState } from "react";
import { CheckToggle, Counter } from "../components/controls";
import { HighlightTextarea } from "../components/HighlightTextarea";
import {
  BackIcon,
  ChevronDownIcon,
  CrossIcon,
  PencilIcon,
  PlusIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
} from "../components/icons";
import { createCrew, loadCrews, saveCrews, type Crew } from "../lib/crews";
import {
  createLimitGroup,
  loadLimitGroups,
  saveLimitGroups,
  LIMIT_GROUP_NAME_MAX,
  LIMIT_GROUP_TEXT_MAX,
  type LimitGroup,
} from "../lib/limitGroups";
import {
  EXTRA_LABELS,
  autoLimitMarks,
  createNewTrip,
  dwellMinutes,
  formatDuration,
  formatReportAt,
  driverDepotFor,
  isTripEmpty,
  tripArrivalStation,
  tripDepartureStation,
  loadTrips,
  saveTrips,
  meterFields,
  workedMinutes,
  type Check,
  type CrewPerson,
  type MeterValues,
  type TaState,
  type TripPassenger,
  type Trip,
  type TripAcceptance,
  type TripDirection,
  type TripStart,
  type TripStop,
  type TripSurrender,
  type TripWork,
} from "../lib/trips";
import { acceptanceNorms } from "../lib/acceptanceNorms";
import { surrenderNorms } from "../lib/surrenderNorms";
import {
  groupNormScenarios,
  withOnTracksGroup,
  ON_TRACKS_ACCEPTANCE,
  ON_TRACKS_MINUTES,
  ON_TRACKS_SURRENDER,
} from "../lib/normGroups";
import { HISTORY_LIMIT, loadTripHistory, removeTripHistory, saveTripHistory, type TripHistory } from "../lib/tripHistory";
import { formatMoney, loadEarnings, tripEarnings } from "../lib/earnings";
import { newId } from "../lib/storage";
import { DRIVER_ROLES, loadDriverProfile } from "../lib/settings";
import { stationFromDepot } from "../lib/depots";
import { SHOULDERS, findShoulder, formatKm, routeTrackText } from "../lib/routes";
import { calcTrainPosition, formatKmPicket } from "../lib/position";
import {
  clipsToLines,
  parseSpeedPdf,
  selectRouteClips,
  transferLines,
  tripWaypoints,
} from "../lib/speedImport";
import {
  STOP_BRAKING_OPTIONS,
  STOP_NORM_SOURCE,
  formatStopMinutes,
  minStopMinutes,
  type StopBraking,
  type StopNorm,
  type StopTrackProfile,
  type StopTrainKind,
} from "../lib/stopNorms";
import { SandTab } from "./SandTab";

type Commit = (updater: (trip: Trip) => Trip, key: string) => void;
type TabProps = { trip: Trip; commit: Commit };

const TABS = [
  { id: "start", label: "Начало" },
  { id: "acceptance", label: "Приёмка" },
  { id: "gear", label: "Экипажная часть" },
  { id: "sandAcceptance", label: "Пескоподача при приёмке" },
  { id: "documents", label: "Получение документов" },
  { id: "work", label: "Поездная работа" },
  { id: "sandSurrender", label: "Пескоподача при сдаче" },
  { id: "surrender", label: "Сдача" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const DIRECTIONS: { id: TripDirection; label: string }[] = [
  { id: "outbound", label: "Поездка туда" },
  { id: "return", label: "Поездка обратно" },
];

export default function TripEditor({
  tripId,
  onBack,
  onSwitch,
}: {
  tripId: string;
  onBack: () => void;
  onSwitch: (tripId: string) => void;
}) {
  const [initial] = useState(() => {
    const found = loadTrips().find((t) => t.id === tripId);
    if (!found) return { trip: createNewTrip(tripId), existed: false };
    // Поездка туда без станции отправления: подставить по депо из «Настроек».
    if (found.direction === "outbound" && !found.start.departureStation.trim()) {
      const station = stationFromDepot(loadDriverProfile().depot);
      if (station) {
        return { trip: { ...found, start: { ...found.start, departureStation: station } }, existed: true };
      }
    }
    return { trip: found, existed: true };
  });
  const [trip, setTrip] = useState<Trip>(initial.trip);
  const [history, setHistory] = useState<TripHistory>(() => loadTripHistory()[tripId] ?? { past: [], future: [] });
  /** Поездка уже была сохранена до открытия: не удаляем её, даже если все поля очистили. */
  const existedRef = useRef(initial.existed);
  const [tab, setTab] = useState<TabId>("start");
  const tabsRef = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState({ left: false, right: false });

  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setArrows((s) => (s.left === left && s.right === right ? s : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const scrollTabs = (dir: -1 | 1) => {
    const el = tabsRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  const tripRef = useRef(trip);
  tripRef.current = trip;
  const historyRef = useRef(history);
  historyRef.current = history;
  const lastCommit = useRef<{ key: string; at: number } | null>(null);
  /** Переключить «туда» / «обратно»: это отдельная поездка со своими данными. */
  const switchDirection = (dir: TripDirection) => {
    const cur = tripRef.current;
    if (cur.direction === dir) return;
    const pairId = cur.pairId || cur.id;
    const all = loadTrips();
    const storedCur = { ...cur, pairId, updatedAt: new Date().toISOString() };
    const idx = all.findIndex((t) => t.id === cur.id);
    if (idx >= 0) all[idx] = storedCur;
    else all.unshift(storedCur);
    const target = all.find((t) => t.pairId === pairId && t.direction === dir && t.id !== cur.id);
    if (target) {
      saveTrips(all);
      onSwitch(target.id);
      return;
    }
    const base = createNewTrip();
    let next: Trip = { ...base, direction: dir, pairId };
    if (dir === "return") {
      // Обратно: станции меняются местами с поездкой туда.
      const from = cur.start.arrivalStation.trim() || cur.work.stretchTo.trim();
      const to = cur.start.departureStation.trim() || cur.work.departure.trim() || cur.work.stretchFrom.trim();
      next = { ...next, start: { ...next.start, departureStation: from, arrivalStation: to } };
    }
    saveTrips([next, ...all]);
    onSwitch(next.id);
  };

  const persistTrip = (next: Trip) => {
    const all = loadTrips();
    const stored = { ...next, updatedAt: new Date().toISOString() };
    const idx = all.findIndex((t) => t.id === next.id);
    if (idx >= 0) all[idx] = stored;
    else all.unshift(stored);
    saveTrips(all);
  };

  const persistHistory = (next: TripHistory) => {
    const map = loadTripHistory();
    if (next.past.length === 0 && next.future.length === 0) delete map[tripId];
    else map[tripId] = next;
    saveTripHistory(map);
  };

  const applyState = (nextTrip: Trip, nextHistory: TripHistory) => {
    tripRef.current = nextTrip;
    historyRef.current = nextHistory;
    setTrip(nextTrip);
    setHistory(nextHistory);
    persistTrip(nextTrip);
    persistHistory(nextHistory);
  };

  /** Автосохранение: каждое изменение сразу пишется на устройство и в историю. */
  const commit: Commit = (updater, key) => {
    const current = tripRef.current;
    const next = updater(current);
    if (next === current) return;
    const now = Date.now();
    const last = lastCommit.current;
    const h = historyRef.current;
    // Быстрый набор текста объединяем в один шаг отмены.
    const past = last && last.key === key && now - last.at < 1500 ? h.past : [...h.past, current].slice(-HISTORY_LIMIT);
    lastCommit.current = { key, at: now };
    applyState(next, { past, future: [] });
  };

  const undo = () => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const prev = h.past[h.past.length - 1];
    const nextHistory: TripHistory = {
      past: h.past.slice(0, -1),
      future: [tripRef.current, ...h.future].slice(0, HISTORY_LIMIT),
    };
    lastCommit.current = null;
    applyState(prev, nextHistory);
  };

  const redo = () => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const next = h.future[0];
    const nextHistory: TripHistory = {
      past: [...h.past, tripRef.current].slice(-HISTORY_LIMIT),
      future: h.future.slice(1),
    };
    lastCommit.current = null;
    applyState(next, nextHistory);
  };

  const goBack = () => {
    // Пустую поездку не держим в истории. Пустую пару к ней тоже убираем.
    const cur = tripRef.current;
    if (!existedRef.current && isTripEmpty(cur)) {
      let all = loadTrips().filter((t) => t.id !== tripId);
      removeTripHistory(tripId);
      if (cur.pairId) {
        const pair = all.find((t) => t.pairId === cur.pairId && t.direction !== cur.direction);
        if (pair && isTripEmpty(pair)) {
          all = all.filter((t) => t.id !== pair.id);
          removeTripHistory(pair.id);
        }
      }
      saveTrips(all);
    }
    onBack();
  };

  return (
    <div className="trip-editor">
      <div className="trip-toolbar">
        <button type="button" className="btn icon" onClick={goBack} aria-label="Назад к поездкам">
          <BackIcon />
        </button>
        <div className="trip-dir" role="group" aria-label="Поездка">
          {DIRECTIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`trip-dir-btn ${trip.direction === d.id ? "active" : ""}`}
              aria-pressed={trip.direction === d.id}
              onClick={() => switchDirection(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn icon"
          onClick={undo}
          disabled={history.past.length === 0}
          aria-label="Отменить последнее изменение"
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className="btn icon"
          onClick={redo}
          disabled={history.future.length === 0}
          aria-label="Повторить изменение"
        >
          <RedoIcon />
        </button>
      </div>

      <div className="trip-body">
        {tab === "start" && <StartTab trip={trip} commit={commit} />}
        {tab === "acceptance" && <AcceptanceTab trip={trip} commit={commit} />}
        {tab === "gear" && <GearTab trip={trip} commit={commit} />}
        {tab === "sandAcceptance" && (
          <SandTab
            title="Пескоподача при приёмке"
            sme={trip.start.sme}
            sections={trip.start.sections}
            smeSections={trip.start.smeSections}
            sand={trip.sandAcceptance}
            onChange={(sand, key) =>
              commit((t) => ({ ...t, sandAcceptance: sand }), `sandAcceptance.${key}`)
            }
          />
        )}
        {tab === "documents" && <DocumentsTab trip={trip} commit={commit} />}
        {tab === "work" && <WorkTab trip={trip} commit={commit} />}
        {tab === "sandSurrender" && (
          <SandTab
            title="Пескоподача при сдаче"
            sme={trip.start.sme}
            sections={trip.start.sections}
            smeSections={trip.start.smeSections}
            sand={trip.sandSurrender}
            onChange={(sand, key) =>
              commit((t) => ({ ...t, sandSurrender: sand }), `sandSurrender.${key}`)
            }
          />
        )}
        {tab === "surrender" && <SurrenderTab trip={trip} commit={commit} />}
      </div>

      <div className="trip-tabs-wrap">
        <button
          type="button"
          className="trip-tabs-arrow"
          onClick={() => scrollTabs(-1)}
          disabled={!arrows.left}
          aria-label="Пролистать разделы влево"
        >
          <BackIcon size={18} />
        </button>
        <div className="trip-tabs" ref={tabsRef} role="tablist" aria-label="Разделы поездки">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`trip-tab ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="trip-tabs-arrow flip-x"
          onClick={() => scrollTabs(1)}
          disabled={!arrows.right}
          aria-label="Пролистать разделы вправо"
        >
          <BackIcon size={18} />
        </button>
      </div>
    </div>
  );
}

/* ===== Начало ===== */

function isPersonEmpty(p: CrewPerson): boolean {
  return p.name.trim() === "" && p.tab.trim() === "";
}

function StartTab({ trip, commit }: TabProps) {
  const start = trip.start;
  const [crews, setCrews] = useState<Crew[]>(() => loadCrews());
  const [saveOpen, setSaveOpen] = useState(false);
  const [crewName, setCrewName] = useState("");
  const [savedNote, setSavedNote] = useState(false);

  const setStart = (patch: Partial<TripStart>, key: string) =>
    commit((t) => ({ ...t, start: { ...t.start, ...patch } }), `start.${key}`);

  const setPerson = (role: "tchm" | "tchmp", patch: Partial<CrewPerson>) =>
    commit(
      (t) => ({
        ...t,
        start: {
          ...t.start,
          crew: { ...t.start.crew, [role]: { ...t.start.crew[role], ...patch } },
        },
      }),
      `crew.${role}.${Object.keys(patch)[0]}`,
    );

  const setExtra = (index: number, patch: Partial<CrewPerson>) =>
    commit(
      (t) => ({
        ...t,
        start: {
          ...t.start,
          crew: {
            ...t.start.crew,
            extra: t.start.crew.extra.map((p, i) => (i === index ? { ...p, ...patch } : p)),
          },
        },
      }),
      `crew.extra.${index}.${Object.keys(patch)[0]}`,
    );

  const addExtra = () =>
    commit(
      (t) => ({
        ...t,
        start: {
          ...t.start,
          crew: { ...t.start.crew, extra: [...t.start.crew.extra, { name: "", tab: "" }].slice(0, EXTRA_LABELS.length) },
        },
      }),
      `crew.extra.add.${start.crew.extra.length}`,
    );

  const removeExtra = (index: number) =>
    commit(
      (t) => ({
        ...t,
        start: {
          ...t.start,
          crew: { ...t.start.crew, extra: t.start.crew.extra.filter((_, i) => i !== index) },
        },
      }),
      `crew.extra.remove.${start.crew.extra.length}`,
    );

  const applyCrew = (crew: Crew) =>
    commit(
      (t) => ({
        ...t,
        start: {
          ...t.start,
          crew: {
            ...t.start.crew,
            tchm: { name: crew.tchmName, tab: crew.tchmTab },
            tchmp: { name: crew.tchmpName, tab: crew.tchmpTab },
          },
        },
        documents:
          crew.depot.trim() !== ""
            ? {
                ...t.documents,
                tchmDepot: crew.depot.trim(),
                tchmpDepot: crew.depot.trim(),
              }
            : t.documents,
      }),
      `crew.apply.${crew.id}`,
    );

  const saveCrew = () => {
    const name = crewName.trim();
    if (!name) return;
    const crew = createCrew(
      name,
      start.crew.tchm.name,
      start.crew.tchm.tab,
      start.crew.tchmp.name,
      start.crew.tchmp.tab,
    );
    const next = [crew, ...crews];
    setCrews(next);
    saveCrews(next);
    setCrewName("");
    setSaveOpen(false);
    setSavedNote(true);
  };

  const crewEmpty = isPersonEmpty(start.crew.tchm) && isPersonEmpty(start.crew.tchmp);
  const profile = loadDriverProfile();
  const depotStation = stationFromDepot(profile.depot);

  return (
    <div className="stack">
      <div className="card form">
        <h3>Поездка</h3>
        <label className="field">
          <span className="field-label">Дата и время явки</span>
          <input
            type="datetime-local"
            value={start.reportAt}
            onChange={(e) => setStart({ reportAt: e.target.value }, "reportAt")}
            aria-label="Дата и время явки"
          />
        </label>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Станция отправления</span>
            <input
              value={start.departureStation}
              onChange={(e) => setStart({ departureStation: e.target.value }, "departureStation")}
              placeholder="Например, Рыбное"
              maxLength={80}
              aria-label="Станция отправления"
            />
          </label>
          <label className="field">
            <span className="field-label">Станция назначения</span>
            <input
              value={start.arrivalStation}
              onChange={(e) => setStart({ arrivalStation: e.target.value }, "arrivalStation")}
              placeholder="Например, Бекасово"
              maxLength={80}
              aria-label="Станция назначения"
            />
          </label>
        </div>
        {profile.depot.trim() !== "" && (
          <p className="hint">
            {depotStation
              ? `Депо из «Настроек»: ${profile.depot.trim()} — станция ${depotStation}. Для поездки туда станция отправления подставляется сама.`
              : `Депо из «Настроек»: ${profile.depot.trim()}. Станция не распознана — впишите её вручную.`}
          </p>
        )}
      </div>

      <div className="card form">
        <h3>Локомотивная бригада</h3>

        {crews.length > 0 && (
          <div className="field">
            <span className="field-label">Готовая бригада из настроек</span>
            <div className="chips">
              {crews.map((c) => (
                <button key={c.id} type="button" className="chip" onClick={() => applyCrew(c)}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="crew-list">
          <PersonFields role="ТЧМ" person={start.crew.tchm} onChange={(patch) => setPerson("tchm", patch)} />
          <PersonFields role="ТЧМП" person={start.crew.tchmp} onChange={(patch) => setPerson("tchmp", patch)} />
          {start.crew.extra.map((person, i) => (
            <PersonFields
              key={i}
              role={EXTRA_LABELS[i]}
              person={person}
              onChange={(patch) => setExtra(i, patch)}
              onRemove={() => removeExtra(i)}
            />
          ))}
        </div>

        {start.crew.extra.length < EXTRA_LABELS.length && (
          <button type="button" className="btn secondary" onClick={addExtra}>
            Добавить человека
          </button>
        )}

        {!saveOpen ? (
          <button type="button" className="btn secondary" onClick={() => setSaveOpen(true)} disabled={crewEmpty}>
            Сохранить бригаду
          </button>
        ) : (
          <div className="save-crew">
            <input
              value={crewName}
              onChange={(e) => {
                setCrewName(e.target.value);
                if (savedNote) setSavedNote(false);
              }}
              placeholder="Название бригады"
              aria-label="Название бригады"
              maxLength={80}
            />
            <div className="row-actions">
              <button type="button" className="btn primary" onClick={saveCrew} disabled={!crewName.trim()}>
                Сохранить
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setSaveOpen(false);
                  setCrewName("");
                }}
              >
                Отмена
              </button>
            </div>
          </div>
        )}
        {savedNote && (
          <p className="hint">Бригада сохранена. Она появится здесь в списке готовых и в разделе «Настройки».</p>
        )}
      </div>

      <div className="card form">
        <h3>Локомотив</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Серия</span>
            <input
              value={start.locomotive}
              onChange={(e) => setStart({ locomotive: e.target.value }, "locomotive")}
              placeholder="Например, ВЛ80"
              maxLength={60}
            />
          </label>
          <label className="field">
            <span className="field-label">Номер</span>
            <input
              value={start.locomotiveNumber}
              onChange={(e) => setStart({ locomotiveNumber: e.target.value }, "locomotiveNumber")}
              placeholder="Например, 1234"
              maxLength={30}
            />
          </label>
        </div>
        <div className="field">
          <span className="field-label">Количество секций</span>
          <Counter
            value={start.sections}
            onChange={(v) => setStart({ sections: v }, "sections")}
            label="Количество секций"
            min={1}
            max={4}
          />
        </div>
        <label className="field">
          <span className="field-label">Записывающее устройство</span>
          <select
            value={start.recordingDevice}
            onChange={(e) => setStart({ recordingDevice: e.target.value }, "recordingDevice")}
            aria-label="Записывающее устройство"
          >
            <option value="лента">Лента</option>
            <option value="кассета">Кассета</option>
            <option value="модуль">Модуль</option>
            <option value="блок">БЛОК</option>
          </select>
        </label>
        <label className="check-line">
          <input type="checkbox" checked={start.sme} onChange={(e) => setStart({ sme: e.target.checked }, "sme")} />
          <span>СМЕ — система многих единиц</span>
        </label>
        {start.sme && (
          <div className="field">
            <span className="field-label">Количество секций в СМЕ</span>
            <Counter
              value={start.smeSections}
              onChange={(v) => setStart({ smeSections: v }, "smeSections")}
              label="Количество секций СМЕ"
              min={1}
              max={4}
            />
          </div>
        )}
        <label className="field">
          <span className="field-label">Путь</span>
          <input
            value={start.track}
            onChange={(e) => setStart({ track: e.target.value }, "track")}
            placeholder="На каком пути стоит"
            maxLength={30}
          />
        </label>
      </div>
    </div>
  );
}

function PersonFields({
  role,
  person,
  onChange,
  onRemove,
}: {
  role: string;
  person: CrewPerson;
  onChange: (patch: Partial<CrewPerson>) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="crew-person">
      <div className="crew-person-head">
        <span className="crew-row-label">{role}</span>
        {onRemove && (
          <button type="button" className="btn icon" onClick={onRemove} aria-label={`Убрать: ${role}`}>
            <CrossIcon size={16} />
          </button>
        )}
      </div>
      <div className="person-grid">
        <label className="field">
          <span className="field-label">Фамилия</span>
          <input
            value={person.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="Фамилия"
            maxLength={60}
            aria-label={`${role}: фамилия`}
          />
        </label>
        <label className="field">
          <span className="field-label">Табельный №</span>
          <input
            value={person.tab}
            onChange={(e) => onChange({ tab: e.target.value })}
            inputMode="numeric"
            placeholder="№"
            maxLength={20}
            aria-label={`${role}: табельный номер`}
          />
        </label>
      </div>
    </div>
  );
}

/* ===== Приёмка ===== */

/** Прибавить минуты к времени HH:MM. Через полночь время переносится на следующие сутки. */
function addMinutesToTime(time: string, minutes: number): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const total = (((h * 60 + min + minutes) % 1440) + 1440) % 1440;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Время окончательного прибытия из «Поездной работы»: последняя остановка с прибытием. */
function finalArrivalTime(trip: Trip): string {
  const stops = trip.work.stops;
  const marked = [...stops].reverse().find((s) => s.finalArrival && s.arrival.trim());
  if (marked) return marked.arrival.trim();
  const last = [...stops].reverse().find((s) => s.arrival.trim());
  return last ? last.arrival.trim() : "";
}

/** Дата и время сдачи для нормы на путях: дата явки, при необходимости следующие сутки. */
function combineShiftDateTime(trip: Trip, time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  const report = new Date(trip.start.reportAt);
  const handover = new Date(trip.surrender.handoverAt);
  const reportOk = Boolean(trip.start.reportAt) && !Number.isNaN(report.getTime());
  let base = new Date();
  if (reportOk) base = report;
  else if (trip.surrender.handoverAt && !Number.isNaN(handover.getTime())) base = handover;
  const result = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, min, 0, 0);
  if (reportOk && result.getTime() <= report.getTime()) result.setDate(result.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${result.getFullYear()}-${pad(result.getMonth() + 1)}-${pad(result.getDate())}T${pad(result.getHours())}:${pad(result.getMinutes())}`;
}

/** Проследование КП: кнопка «На путях» и время. На путях время не нужно. */
function KpField({
  label,
  time,
  onTracks,
  onTime,
  onTracksChange,
}: {
  label: string;
  time: string;
  onTracks: boolean;
  onTime: (value: string) => void;
  onTracksChange: (value: boolean) => void;
}) {
  return (
    <div className={`field kp-field ${onTracks ? "on-tracks" : ""}`}>
      <span className="field-label">{label}</span>
      <div className="kp-row">
        <button
          type="button"
          className={`kp-track-btn ${onTracks ? "active" : ""}`}
          aria-pressed={onTracks}
          aria-label={`${label}: на путях`}
          onClick={() => {
            const next = !onTracks;
            if (next) onTime("");
            onTracksChange(next);
          }}
        >
          На путях
        </button>
        <input
          type="time"
          value={onTracks ? "" : time}
          onChange={(e) => onTime(e.target.value)}
          disabled={onTracks}
          aria-label={`${label}: время`}
        />
      </div>
    </div>
  );
}

function MeterBlock({
  title,
  checked,
  values,
  showSecond,
  onCheck,
  onValue,
  previous,
}: {
  title: string;
  checked: Check;
  values: MeterValues;
  showSecond: boolean;
  onCheck: (v: Check) => void;
  onValue: (field: keyof MeterValues, value: string) => void;
  previous?: MeterValues;
}) {
  const off = checked === "bad";
  const fields = meterFields(showSecond);
  const prevParts = previous
    ? fields.filter((f) => previous[f.id].trim() !== "").map((f) => `${f.label} — ${previous[f.id]}`)
    : [];
  return (
    <div className={`meter ${off ? "off" : ""}`}>
      <div className="check-row">
        <span className="check-label">{title}</span>
        <CheckToggle value={checked} onChange={onCheck} label={title} />
      </div>
      <div className="meter-grid">
        {fields.map((f) => (
          <label className="field" key={f.id}>
            <span className="field-label">{f.label}</span>
            <input
              value={values[f.id]}
              onChange={(e) => onValue(f.id, e.target.value)}
              disabled={off}
              inputMode="decimal"
              placeholder={off ? "—" : ""}
              aria-label={`${title}: ${f.label}`}
            />
          </label>
        ))}
      </div>
      {previous && (
        <p className="hint meter-prev">
          Прошлые значения из приёмки: {prevParts.length > 0 ? prevParts.join(" · ") : "не заполнены"}
        </p>
      )}
    </div>
  );
}

function AcceptanceTab({ trip, commit }: TabProps) {
  const a = trip.acceptance;
  const start = trip.start;
  const sme = trip.start.sme;
  const setA = (patch: Partial<TripAcceptance>, key: string) =>
    commit((t) => ({ ...t, acceptance: { ...t.acceptance, ...patch } }), `acc.${key}`);
  const setMeter = (which: "meter" | "recuperation", field: keyof MeterValues, value: string) =>
    commit(
      (t) => ({
        ...t,
        acceptance: { ...t.acceptance, [which]: { ...t.acceptance[which], [field]: value } },
      }),
      `acc.${which}.${field}`,
    );

  const scenarioGroups = withOnTracksGroup(groupNormScenarios(acceptanceNorms), ON_TRACKS_ACCEPTANCE);
  const onTracks = a.normScenario === ON_TRACKS_ACCEPTANCE;
  const normDevice = start.recordingDevice === "лента" ? "лента" : "кассета";
  const norm = onTracks
    ? undefined
    : acceptanceNorms.find(
        (n) =>
          n.scenario === a.normScenario && n.device === normDevice && n.sections === start.sections,
      );
  const reportOk = (() => {
    const d = new Date(trip.start.reportAt);
    return Boolean(trip.start.reportAt) && !Number.isNaN(d.getTime());
  })();
  const tracksStartOk = Boolean(addMinutesToTime(a.startTime, ON_TRACKS_MINUTES));
  const setAccStart = (value: string) => {
    if (onTracks) {
      const endTime = addMinutesToTime(value, ON_TRACKS_MINUTES) ?? "";
      setA({ startTime: value, endTime }, "startTime");
    } else {
      setA({ startTime: value }, "startTime");
    }
  };
  const applyNorm = () => {
    if (onTracks) {
      const endTime = addMinutesToTime(a.startTime, ON_TRACKS_MINUTES);
      if (!endTime) return;
      setA({ endTime }, "norm");
      return;
    }
    if (!norm || !trip.start.reportAt) return;
    const report = new Date(trip.start.reportAt);
    if (Number.isNaN(report.getTime())) return;
    const fmt = (d: Date) =>
      `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const add = (mins: number) => {
      const d = new Date(report.getTime() + mins * 60000);
      return fmt(d);
    };
    setA(
      {
        startTime: add(norm.arrivalToAcceptance),
        endTime: add(norm.arrivalToAcceptance + norm.acceptance),
        kpOutTime: add(norm.arrivalToKp),
        kpOutOnTracks: false,
      },
      "norm",
    );
  };

  return (
    <div className="stack">
      <div className="card form">
        <h3>Норма ПЗВ</h3>
        <label className="field">
          <span className="field-label">Сценарий приёмки</span>
          <select
            value={a.normScenario}
            onChange={(e) => setA({ normScenario: e.target.value }, "normScenario")}
            aria-label="Сценарий приёмки"
          >
            <option value="">Не выбрано</option>
            {scenarioGroups.map((g) => (
              <optgroup key={g.station} label={g.station}>
                {g.scenarios.map((scenario) => (
                  <option key={scenario} value={scenario}>
                    {scenario}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {!onTracks && (
          <p className="hint">
            Устройство: {normDevice}; секций: {start.sections}. Норма берётся из таблицы ТЧЭ-38.
          </p>
        )}
        {a.normScenario && !onTracks && !norm && (
          <p className="cloud-msg err" role="alert">
            Для этого сценария нет нормы при устройстве «{start.recordingDevice || "не выбрано"}» и{" "}
            {start.sections} секц. Проверьте устройство и число секций в начале поездки.
          </p>
        )}
        {norm && (
          <p className="hint">
            Приёмка: {norm.arrivalToAcceptance}–{norm.arrivalToAcceptance + norm.acceptance} мин от явки;
            КП: {norm.arrivalToKp} мин; отправление: {norm.arrivalToDeparture} мин.
          </p>
        )}
        {onTracks && (
          <p className="hint">
            Приёмка на путях занимает {ON_TRACKS_MINUTES} мин. Конец приёмки считается сам: время вставки кассеты +{" "}
            {ON_TRACKS_MINUTES} мин.
          </p>
        )}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={applyNorm}
          disabled={onTracks ? !tracksStartOk : !norm || !reportOk}
        >
          Рассчитать по норме
        </button>
      </div>
      <div className="card form">
        <h3>Время приёмки</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">{onTracks ? "Время вставки кассеты" : "Начало приёмки"}</span>
            <input
              type="time"
              value={a.startTime}
              onChange={(e) => setAccStart(e.target.value)}
              aria-label={onTracks ? "Время вставки кассеты" : "Начало приёмки"}
            />
          </label>
          <label className="field">
            <span className="field-label">Конец приёмки</span>
            <input
              type="time"
              value={a.endTime}
              onChange={(e) => setA({ endTime: e.target.value }, "endTime")}
              readOnly={onTracks}
              aria-label="Конец приёмки"
            />
          </label>
        </div>
        <KpField
          label="Проследование КП при выходе"
          time={a.kpOutTime}
          onTracks={a.kpOutOnTracks}
          onTime={(v) => setA({ kpOutTime: v }, "kpOutTime")}
          onTracksChange={(v) => setA({ kpOutOnTracks: v }, "kpOutTracks")}
        />
        <p className="hint">Нажмите «На путях», если КП на путях. Тогда время не нужно.</p>
      </div>

      <div className="card form">
        <h3>Журнал</h3>
        <div className="check-row">
          <span className="check-label">Прошлые записи в журнале проверены</span>
          <CheckToggle
            value={a.journalChecked}
            onChange={(v) => setA({ journalChecked: v }, "journal")}
            label="Прошлые записи в журнале проверены"
          />
        </div>
        <label className="field">
          <span className="field-label">Заметка к разделу</span>
          <textarea
            value={a.journalNote}
            onChange={(e) => setA({ journalNote: e.target.value }, "journalNote")}
            rows={3}
            placeholder="Что было записано в журнале"
          />
        </label>
      </div>

      <div className="card form">
        <h3>Приборы и снаряжение</h3>
        <div className="list-rows">
          <div className="check-row">
            <span className="check-label">Приборы безопасности исправны и в наличии</span>
            <CheckToggle
              value={a.safetyDevices}
              onChange={(v) => setA({ safetyDevices: v }, "safety")}
              label="Приборы безопасности исправны и в наличии"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Тифон исправен и в наличии</span>
            <CheckToggle value={a.horn} onChange={(v) => setA({ horn: v }, "horn")} label="Тифон исправен и в наличии" />
          </div>
          <div className="check-row">
            <span className="check-label">Свисток исправен и в наличии</span>
            <CheckToggle
              value={a.whistle}
              onChange={(v) => setA({ whistle: v }, "whistle")}
              label="Свисток исправен и в наличии"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Песочные бункера более 50%</span>
            <CheckToggle
              value={a.sandBunkers}
              onChange={(v) => setA({ sandBunkers: v }, "sand")}
              label="Песочные бункера более 50%"
            />
          </div>
          <div className="counter-row">
            <span className="check-label">Тормозные башмаки, шт.</span>
            <Counter
              value={a.brakeShoes}
              onChange={(v) => setA({ brakeShoes: v }, "brakeShoes")}
              label="Тормозные башмаки"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Количество тормозных башмаков соответствует журналу</span>
            <CheckToggle
              value={a.brakeShoesMatchJournal}
              onChange={(v) => setA({ brakeShoesMatchJournal: v }, "brakeShoesMatchJournal")}
              label="Количество тормозных башмаков соответствует журналу"
            />
          </div>
          <div className="counter-row">
            <span className="check-label">Огнетушители, шт.</span>
            <Counter
              value={a.extinguishers}
              onChange={(v) => setA({ extinguishers: v }, "extinguishers")}
              label="Огнетушители"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Количество огнетушителей соответствует журналу</span>
            <CheckToggle
              value={a.extinguishersMatchJournal}
              onChange={(v) => setA({ extinguishersMatchJournal: v }, "extMatch")}
              label="Количество огнетушителей соответствует журналу"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Печи и сиденья</span>
            <CheckToggle
              value={a.stovesSeats}
              onChange={(v) => setA({ stovesSeats: v }, "stovesSeats")}
              label="Печи и сиденья"
            />
          </div>
          <div className="check-row">
            <span className="check-label">Дублёрские кресла</span>
            <CheckToggle
              value={a.spareSeats}
              onChange={(v) => setA({ spareSeats: v }, "spareSeats")}
              label="Дублёрские кресла"
            />
          </div>
          <label className="field">
            <span className="field-label">ТА</span>
            <select
              value={a.ta}
              onChange={(e) => setA({ ta: e.target.value as TaState }, "ta")}
              aria-label="ТА"
            >
              <option value="">Не выбрано</option>
              <option value="oplombirovana">Опломбирована</option>
              <option value="v-nalichii">В наличии</option>
              <option value="razoborudovana">Разоборудована</option>
            </select>
          </label>
        </div>
      </div>

      <div className="card form">
        <h3>Счётчики электроэнергии</h3>
        <div className="list-rows">
          <MeterBlock
            title="Основной счётчик"
            checked={a.meterChecked}
            values={a.meter}
            showSecond={sme}
            onCheck={(v) => setA({ meterChecked: v }, "meterChecked")}
            onValue={(f, v) => setMeter("meter", f, v)}
          />
          <MeterBlock
            title="Рекуперация"
            checked={a.recuperationChecked}
            values={a.recuperation}
            showSecond={sme}
            onCheck={(v) => setA({ recuperationChecked: v }, "recupChecked")}
            onValue={(f, v) => setMeter("recuperation", f, v)}
          />
        </div>
        {!sme && (
          <p className="hint">Поля «СМЕ: Секция А(1)» и «СМЕ: Секция Б(2)» появятся, если в «Начале» отмечено «СМЕ».</p>
        )}
      </div>
    </div>
  );
}

/* ===== Получение документов ===== */

function DocumentsTab({ trip, commit }: TabProps) {
  const profile = loadDriverProfile();
  const d = trip.documents;
  const s = trip.start;
  const setD = (patch: Partial<typeof d>, key: string) =>
    commit((t) => ({ ...t, documents: { ...t.documents, ...patch } }), `docs.${key}`);
  const loco = [s.locomotive.trim(), s.locomotiveNumber.trim()].filter(Boolean).join(" ") || "—";
  const crewRows: { role: string; text: string }[] = [
    { role: DRIVER_ROLES[0].label, text: [s.crew.tchm.name.trim(), s.crew.tchm.tab.trim()].filter(Boolean).join(", ") || "—" },
    { role: DRIVER_ROLES[1].label, text: [s.crew.tchmp.name.trim(), s.crew.tchmp.tab.trim()].filter(Boolean).join(", ") || "—" },
    ...s.crew.extra.map((p, i) => ({
      role: EXTRA_LABELS[i],
      text: [p.name.trim(), p.tab.trim()].filter(Boolean).join(", ") || "—",
    })),
  ];
  const myRole = DRIVER_ROLES.find((r) => r.id === profile.role)?.label ?? "";
  // Станции берутся из «Начала».
  const autoDeparture = tripDepartureStation(trip);
  const autoArrival = tripArrivalStation(trip);
  const autoTchmDepot = driverDepotFor("tchm", profile);
  const autoTchmpDepot = driverDepotFor("tchmp", profile);

  return (
    <div className="stack">
      <div className="card form">
        <h3>Получение документов</h3>
        <p className="hint">
          Справочные сведения для получения документов. Они сохраняются в поездке и не влияют на расчёт заработка.
        </p>
        <div className="field">
          <span className="field-label">Локомотивная бригада</span>
          <div className="readonly-list">
            {crewRows.map((r) => (
              <div className="readonly-row" key={r.role}>
                <span className="muted">{r.role}</span>
                <span>{r.text}</span>
              </div>
            ))}
          </div>
          <p className="hint">
            Бригада берётся из раздела «Начало». Ваша должность: {" "}
            {myRole}
            {profile.name.trim() ? `, ${profile.name.trim()}` : ""}
            {profile.depot.trim() ? `, депо приписки ${profile.depot.trim()}` : ""}. Изменить можно в «Настройках».
          </p>
        </div>
        <div className="field">
          <span className="field-label">Серия и номер локомотива</span>
          <div className="readonly-value" aria-label="Серия и номер локомотива">
            {loco}
          </div>
          <p className="hint">Берётся из раздела «Начало».</p>
        </div>
        <label className="field">
          <span className="field-label">Путь, на котором стоите</span>
          <input
            value={d.track}
            onChange={(e) => setD({ track: e.target.value }, "track")}
            placeholder="Например, 5"
            maxLength={30}
          />
          <p className="hint">Записывается вручную.</p>
        </label>
      </div>

      <div className="card form">
        <h3>Данные для документов</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Станция отправления</span>
            <input
              value={d.station || autoDeparture}
              onChange={(e) => setD({ station: e.target.value }, "station")}
              placeholder="Например, Рыбное"
              maxLength={80}
              aria-label="Станция отправления"
            />
          </label>
          <label className="field">
            <span className="field-label">Станция назначения</span>
            <input
              value={d.arrivalStation || autoArrival}
              onChange={(e) => setD({ arrivalStation: e.target.value }, "arrivalStation")}
              placeholder="Например, Бекасово"
              maxLength={80}
              aria-label="Станция назначения"
            />
          </label>
        </div>
        <p className="hint">Станции подставляются из раздела «Начало». Здесь их можно поправить для этой поездки.</p>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Депо приписки машиниста</span>
            <input
              value={d.tchmDepot || autoTchmDepot}
              onChange={(e) => setD({ tchmDepot: e.target.value }, "tchmDepot")}
              placeholder="Например, ТЧЭ-38 Рыбное"
              maxLength={80}
              aria-label="Депо приписки машиниста"
            />
          </label>
          <label className="field">
            <span className="field-label">Депо приписки помощника</span>
            <input
              value={d.tchmpDepot || autoTchmpDepot}
              onChange={(e) => setD({ tchmpDepot: e.target.value }, "tchmpDepot")}
              placeholder="Например, ТЧЭ-38 Рыбное"
              maxLength={80}
              aria-label="Депо приписки помощника машиниста"
            />
          </label>
        </div>
        <p className="hint">
          Своё депо приписки подставляется из «Настроек». Депо второго человека впишите здесь.
        </p>
        <label className="field">
          <span className="field-label">Номер удостоверения</span>
          <input
            value={d.licenseNumber || profile.licenseNumber}
            onChange={(e) => setD({ licenseNumber: e.target.value }, "licenseNumber")}
            placeholder="Например, 1234"
            maxLength={40}
          />
        </label>
        <p className="hint">
          По умолчанию подставляется номер удостоверения из «Настроек». Здесь его можно поменять для этой поездки.
        </p>
      </div>

      <div className="card form">
        <h3>Отметки</h3>
        <div className="check-row">
          <span className="check-label">Съезжали с тормозных башмаков</span>
          <CheckToggle
            value={d.offShoes}
            onChange={(v) => setD({ offShoes: v }, "offShoes")}
            label="Съезжали с тормозных башмаков"
          />
        </div>
        <div className="check-row">
          <span className="check-label">Брали локомотив на воздух</span>
          <CheckToggle
            value={d.onAir}
            onChange={(v) => setD({ onAir: v }, "onAir")}
            label="Брали локомотив на воздух"
          />
        </div>
      </div>
    </div>
  );
}

/* ===== Поездная работа ===== */

type WorkSub = "train" | "stretch" | "stops" | "limits" | "remarks";

const WORK_SUBS: { id: WorkSub; label: string }[] = [
  { id: "train", label: "Поезд" },
  { id: "stretch", label: "Перегон" },
  { id: "stops", label: "Остановки" },
  { id: "limits", label: "Ограничения и пробы" },
  { id: "remarks", label: "Замечания" },
];

function StretchSection({
  work,
  setW,
}: {
  work: TripWork;
  setW: (patch: Partial<TripWork>, key: string) => void;
}) {
  const shoulder = findShoulder(work.stretchFrom, work.stretchTo);
  const variant = shoulder ? shoulder.variants.find((v) => v.id === work.routeVia) ?? null : null;

  const pickShoulder = (id: string) => {
    const next = SHOULDERS.find((s) => s.id === id);
    if (!next || shoulder?.id === next.id) return;
    // Новое плечо — путь ещё не выбран, спрашиваем «через что».
    setW({ stretchFrom: next.from, stretchTo: next.to, routeVia: "" }, "shoulder");
  };

  return (
    <div className="card form">
      <h3>Перегон</h3>
      <label className="field">
        <span className="field-label">Плечо</span>
        <select
          value={shoulder?.id ?? ""}
          onChange={(e) => pickShoulder(e.target.value)}
          aria-label="Плечо"
        >
          <option value="">Не выбрано</option>
          {SHOULDERS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.from} — {s.to}
            </option>
          ))}
        </select>
      </label>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">Станция отправления</span>
          <input
            value={work.stretchFrom}
            onChange={(e) => setW({ stretchFrom: e.target.value }, "stretchFrom")}
            placeholder="Например, Рыбное"
            maxLength={80}
          />
        </label>
        <label className="field">
          <span className="field-label">Станция назначения</span>
          <input
            value={work.stretchTo}
            onChange={(e) => setW({ stretchTo: e.target.value }, "stretchTo")}
            placeholder="Например, Бекасово"
            maxLength={80}
          />
        </label>
      </div>

      {shoulder && shoulder.variants.length === 0 && (
        <p className="hint">
          Плечо {shoulder.from} — {shoulder.to}: пути и станции по нему пока не заполнены. Станции можно вписать
          вручную в полях выше.
        </p>
      )}

      {shoulder && shoulder.variants.length > 0 && (
        <>
          <div className="field">
            <span className="field-label">Путь: через что поедете</span>
            <div className="segments segments-wrap" role="group" aria-label="Путь: через что поедете">
              {shoulder.variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`segment ${work.routeVia === v.id ? "active" : ""}`}
                  aria-pressed={work.routeVia === v.id}
                  onClick={() => setW({ routeVia: work.routeVia === v.id ? "" : v.id }, "routeVia")}
                >
                  {v.title}
                </button>
              ))}
            </div>
          </div>

          {!variant && (
            <p className="hint">
              Выберите, через что поедете: {shoulder.from} — {shoulder.to}. Ниже появятся все станции по пути и их
              километры.
            </p>
          )}

          {variant && variant.stations.length === 0 && (
            <p className="hint">Станции для пути «{variant.title}» пока не заполнены.</p>
          )}

          {variant && variant.stations.length > 0 && (
            <div className="field">
              <span className="field-label">
                Станции по пути · {variant.title.toLowerCase()} · {variant.stations.length}
              </span>
              <div className="route-stations" role="table" aria-label="Станции по пути и километры">
                <div className="route-row route-head" role="row">
                  <span role="columnheader">Станция</span>
                  <span role="columnheader">Км от Москвы</span>
                </div>
                {variant.stations.map((s, i) => (
                  <div className="route-row" role="row" key={`${s.name}-${i}`}>
                    <span role="cell">{s.name}</span>
                    <span role="cell" className="route-km">
                      {formatKm(s.km)}
                    </span>
                  </div>
                ))}
              </div>
              <p className="hint">Километраж указан от Москвы (Казанский вокзал).</p>
            </div>
          )}
        </>
      )}

      {!shoulder && (
        <p className="hint">
          Перегон: {work.stretchFrom || "—"} — {work.stretchTo || "—"}. Выберите плечо из списка или впишите
          станции вручную.
        </p>
      )}
    </div>
  );
}

function StopNormHint({ norm, stop }: { norm: StopNorm; stop: TripStop }) {
  const actual = dwellMinutes(stop.arrival, stop.departure);
  const final = stop.finalArrival;
  let status: string;
  let tone: "ok" | "warn" | "info" = "info";
  if (final) {
    status = "Окончательное прибытие: стоянку перед отправлением не проверяем.";
  } else if (actual !== null) {
    if (actual >= norm.minutes) {
      status = `Простой ${formatStopMinutes(actual)} — минимум выдержан.`;
      tone = "ok";
    } else {
      status = `Простой ${formatStopMinutes(actual)} — не хватает ${formatStopMinutes(norm.minutes - actual)}.`;
      tone = "warn";
    }
  } else if (stop.dwell > 0) {
    if (stop.dwell >= norm.minutes) {
      status = `Простой ${formatStopMinutes(stop.dwell)} — минимум выдержан.`;
      tone = "ok";
    } else {
      status = `Простой ${formatStopMinutes(stop.dwell)} — не хватает ${formatStopMinutes(norm.minutes - stop.dwell)}. Время прибытия и отправления не указано — считаю по полю «Сколько минут простоял».`;
      tone = "warn";
    }
  } else {
    status = "Укажите время прибытия и отправления — проверю, хватает ли стоянки.";
  }
  return (
    <div className={`stop-norm ${tone}`} role="status">
      <strong>Минимум стоянки: {formatStopMinutes(norm.minutes)}</strong>
      <span className="stop-norm-title">{norm.title}</span>
      <span>{norm.reason}</span>
      {norm.note && <span>{norm.note}</span>}
      <span className="stop-norm-status">{status}</span>
      <span className="stop-norm-source">Норма: {STOP_NORM_SOURCE}</span>
    </div>
  );
}

function TrainPositionCard({
  trip,
  work,
  setW,
}: {
  trip: Trip;
  work: TripWork;
  setW: (patch: Partial<TripWork>, key: string) => void;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const shoulder = findShoulder(work.stretchFrom, work.stretchTo);
  const variant = shoulder?.variants.find((v) => v.id === work.routeVia) ?? null;
  const stations = variant?.stations ?? [];
  const manual = stations.some((s) => s.name === work.positionStation);
  const pos = stations.length
    ? calcTrainPosition({
        stations,
        stops: work.stops,
        reportAt: trip.start.reportAt,
        now,
        manualStation: work.positionStation,
      })
    : null;
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return (
    <div className="card position-card" aria-label="Примерное положение поезда">
      <div className="position-head">
        <span className="field-label">Где сейчас поезд</span>
        <span className="position-time">Сейчас {clock}</span>
      </div>
      {pos ? (
        <>
          <strong className="position-km">
            {pos.mode === "moving" ? "≈ " : ""}
            {formatKmPicket(pos.km)}
          </strong>
          <span className="position-place">{pos.place}</span>
          <span className="position-note">{pos.note}</span>
        </>
      ) : (
        <p className="hint">
          {stations.length === 0
            ? "Выберите путь в разделе «Перегон», чтобы приложение считало километр по станциям."
            : "Укажите время отправления и остановки с названиями станций из списка пути — приложение посчитает примерный километр по времени."}
        </p>
      )}
      {stations.length > 0 && (
        <label className="field position-select">
          <span className="field-label">Я на станции (вручную)</span>
          <select
            value={manual ? work.positionStation : ""}
            onChange={(e) => setW({ positionStation: e.target.value }, "positionStation")}
            aria-label="Я на станции"
          >
            <option value="">Считать по времени</option>
            {stations.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} · {formatKm(s.km)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function WorkTab({ trip, commit }: TabProps) {
  const w = trip.work;
  const [sub, setSub] = useState<WorkSub>("train");
  const earn = tripEarnings(trip, loadEarnings());
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [groups, setGroups] = useState<LimitGroup[]>(() => loadLimitGroups());
  const [groupFormOpen, setGroupFormOpen] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupText, setGroupText] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const setTrainNum = (field: "trainWeight" | "trainLength", value: string) => {
    const clean = value.replace(/[^\d.,]/g, "").slice(0, 9);
    setW({ [field]: clean }, field);
  };
  const setW = (patch: Partial<TripWork>, key: string) =>
    commit((t) => ({ ...t, work: { ...t.work, ...patch } }), `work.${key}`);

  const departureStation = () =>
    trip.start.departureStation.trim() || trip.work.departure.trim() || trip.work.stretchFrom.trim();

  const addStop = () => {
    const id = newId();
    commit(
      (t) => {
        const base =
          t.work.stops.length === 0
            ? [
                {
                  id: newId(),
                  name: trip.start.departureStation.trim() || t.work.departure.trim() || t.work.stretchFrom.trim(),
                  arrival: "",
                  departure: "",
                  dwell: 0,
                  braking: "" as StopBraking,
                  finalArrival: false,
                },
              ]
            : t.work.stops.map((s, i) =>
                i === t.work.stops.length - 1 ? { ...s, finalArrival: false } : s,
              );
        return {
          ...t,
          work: {
            ...t.work,
            stops: [
              ...base,
              { id, name: "", arrival: "", departure: "", dwell: 0, braking: "" as StopBraking, finalArrival: false },
            ],
          },
        };
      },
      `work.stops.add.${w.stops.length}`,
    );
  };

  /** Первая остановка — станция отправления: меняем только время отправления. */
  const setFirstDeparture = (value: string) =>
    commit((t) => {
      if (t.work.stops.length === 0) {
        const name = t.start.departureStation.trim() || t.work.departure.trim() || t.work.stretchFrom.trim();
        return {
          ...t,
          work: {
            ...t.work,
            stops: [
              { id: newId(), name, arrival: "", departure: value, dwell: 0, braking: "", finalArrival: false },
            ],
          },
        };
      }
      return {
        ...t,
        work: {
          ...t.work,
          stops: t.work.stops.map((s, i) =>
            i === 0 ? { ...s, departure: value, arrival: "" } : s,
          ),
        },
      };
    }, "work.stops.first.departure");

  const setStop = (id: string, patch: Partial<TripStop>, key: string) =>
    commit(
      (t) => ({
        ...t,
        work: { ...t.work, stops: t.work.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) },
      }),
      `work.stops.${id}.${key}`,
    );

  const setStopTime = (stop: TripStop, field: "arrival" | "departure", value: string) => {
    const next = { ...stop, [field]: value };
    const dwell = dwellMinutes(next.arrival, next.departure);
    setStop(stop.id, dwell !== null ? { [field]: value, dwell } : { [field]: value }, field);
  };

  const removeStop = (id: string) =>
    commit(
      (t) => ({ ...t, work: { ...t.work, stops: t.work.stops.filter((s) => s.id !== id) } }),
      `work.stops.remove.${id}`,
    );

  const textLines = (value: string) =>
    value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

  const appendLines = (current: string, add: string) => {
    const have = new Set(textLines(current));
    const missing = textLines(add).filter((l) => !have.has(l));
    if (missing.length === 0) return current;
    const base = current.replace(/\s+$/, "");
    return base ? `${base}\n${missing.join("\n")}` : missing.join("\n");
  };

  const removeLines = (current: string, remove: string, keep: string[]) => {
    const removeSet = new Set(textLines(remove));
    const keepSet = new Set(keep);
    return current
      .split(/\r?\n/)
      .filter((l) => {
        const t = l.trim();
        return !t || !removeSet.has(t) || keepSet.has(t);
      })
      .join("\n");
  };

  /** Включить или выключить постоянную выписку скоростей: её строки переносятся в поле ниже. */
  const togglePermanent = (group: { id: string; name: string; text: string }) =>
    commit((t) => {
      const has = t.work.permanentLimits.some((g) => g.id === group.id);
      if (has) {
        const remaining = t.work.permanentLimits.filter((g) => g.id !== group.id);
        const keep = remaining.flatMap((g) => transferLines(g.text));
        return {
          ...t,
          work: {
            ...t.work,
            permanentLimits: remaining,
            limitNotes: removeLines(t.work.limitNotes, transferLines(group.text).join("\n"), keep),
          },
        };
      }
      return {
        ...t,
        work: {
          ...t.work,
          permanentLimits: [...t.work.permanentLimits, { id: group.id, name: group.name, text: group.text }],
          limitNotes: appendLines(t.work.limitNotes, transferLines(group.text).join("\n")),
        },
      };
    }, `work.permanentLimits.${group.id}`);

  const resetGroupForm = () => {
    setGroupFormOpen(false);
    setGroupId(null);
    setGroupName("");
    setGroupText("");
  };

  const openGroupForm = (group?: LimitGroup) => {
    setGroupFormOpen(true);
    setGroupId(group?.id ?? null);
    setGroupName(group?.name ?? "");
    setGroupText(group?.text ?? "");
  };

  const saveGroup = () => {
    const name = groupName.trim();
    const body = groupText.trim();
    if (!name || !body) return;
    const now = new Date().toISOString();
    const savedId = groupId;
    const next = savedId
      ? groups.map((g) => (g.id === savedId ? { ...g, name, text: body, updatedAt: now } : g))
      : [createLimitGroup(name, body), ...groups];
    setGroups(next);
    saveLimitGroups(next);
    // Группа уже включена в эту поездку — обновляем её строки и в поле ограничений.
    if (savedId && w.permanentLimits.some((g) => g.id === savedId)) {
      commit((t) => {
        const prev = t.work.permanentLimits.find((g) => g.id === savedId);
        if (!prev) return t;
        const remaining = t.work.permanentLimits.filter((g) => g.id !== savedId);
        const keep = remaining.flatMap((g) => transferLines(g.text));
        const cleaned = removeLines(t.work.limitNotes, transferLines(prev.text).join("\n"), keep);
        return {
          ...t,
          work: {
            ...t.work,
            permanentLimits: t.work.permanentLimits.map((g) =>
              g.id === savedId ? { ...g, name, text: body } : g,
            ),
            limitNotes: appendLines(cleaned, transferLines(body).join("\n")),
          },
        };
      }, `work.permanentLimits.edit.${savedId}`);
    }
    resetGroupForm();
  };

  const removeGroup = (group: LimitGroup) => {
    if (!window.confirm(`Удалить группу ограничений «${group.name}»?`)) return;
    const next = groups.filter((g) => g.id !== group.id);
    setGroups(next);
    saveLimitGroups(next);
    if (groupId === group.id) resetGroupForm();
  };

  const removeAllGroups = () => {
    if (groups.length === 0) return;
    if (
      !window.confirm(
        "Удалить все группы постоянных выписок скоростей? Строки включённых групп в этой поездке тоже уберутся из поля ограничений.",
      )
    ) {
      return;
    }
    setGroups([]);
    saveLimitGroups([]);
    resetGroupForm();
    commit((t) => {
      if (t.work.permanentLimits.length === 0) return t;
      const removed = t.work.permanentLimits.flatMap((g) => transferLines(g.text));
      return {
        ...t,
        work: {
          ...t.work,
          permanentLimits: [],
          limitNotes: removeLines(t.work.limitNotes, removed.join("\n"), []),
        },
      };
    }, "work.permanentLimits.clear");
  };

  const allGroups = [
    ...groups.map((g) => ({ id: g.id, name: g.name, text: g.text, missing: false })),
    ...w.permanentLimits
      .filter((p) => !groups.some((g) => g.id === p.id))
      .map((p) => ({ id: p.id, name: p.name || "Без названия", text: p.text, missing: true })),
  ];
  const permanentLines = w.permanentLimits.flatMap((g) => transferLines(g.text));
  const startDeparture = trip.start.departureStation.trim();
  const shoulder = findShoulder(w.stretchFrom, w.stretchTo);
  const pickShoulder = (id: string) => {
    const next = SHOULDERS.find((s) => s.id === id);
    if (!next && id !== "") return;
    if (id === "" || shoulder?.id === next?.id) {
      setW({ stretchFrom: "", stretchTo: "", routeVia: "" }, "shoulder");
      return;
    }
    setW({ stretchFrom: next!.from, stretchTo: next!.to, routeVia: "" }, "shoulder");
  };

  /** Импорт PDF: читает весь файл, берёт выбранный перегон и сразу переносит его выписку в поездку. */
  const handleSpeedPdf = async (file: File) => {
    setImporting(true);
    setImportMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const doc = await parseSpeedPdf(buffer);
      const shoulder = findShoulder(w.stretchFrom, w.stretchTo);
      const variant = shoulder?.variants.find((v) => v.id === w.routeVia) ?? null;
      const waypoints = tripWaypoints({
        stretchFrom: w.stretchFrom,
        stretchTo: w.stretchTo,
        routeStations: variant?.stations ?? [],
        stops: w.stops.map((s) => s.name),
        departure: departureStation(),
        arrival: tripArrivalStation(trip),
      });
      const clips = selectRouteClips(doc.sections, waypoints);
      const comboFrom = w.stretchFrom.trim() || startDeparture;
      const comboTo = w.stretchTo.trim() || tripArrivalStation(trip).trim();
      if (clips.length === 0 || !comboFrom || !comboTo) {
        setImportMsg({
          ok: false,
          text: "Выберите перегон и путь в разделе «Поезд» — по ним собирается выписка из PDF.",
        });
        return;
      }

      const route = clipsToLines(clips, w.emptyWagons);
      if (route.lines.length === 0) {
        setImportMsg({ ok: false, text: "По выбранному перегону в PDF нет данных." });
        return;
      }

      const name = `${comboFrom} — ${comboTo}`;
      // В группе — полный текст, в поле поездки — короткий (проба тормозов: «N км ПТ — N км/ч»).
      const body = route.lines.join("\n").slice(0, LIMIT_GROUP_TEXT_MAX);
      const transferBody = route.transferLines.join("\n");
      const now = new Date().toISOString();
      const key = name.trim().toLowerCase();
      const next = [...groups];
      const idx = next.findIndex((g) => g.name.trim().toLowerCase() === key);
      let saved: LimitGroup;
      if (idx >= 0) {
        saved = { ...next[idx], text: body, updatedAt: now };
        next[idx] = saved;
      } else {
        saved = { ...createLimitGroup(name, body), updatedAt: now };
        next.unshift(saved);
      }
      setGroups(next);
      saveLimitGroups(next);

      commit(
        (t) => {
          const prev = t.work.permanentLimits.find((g) => g.id === saved.id);
          const remaining = t.work.permanentLimits.filter((g) => g.id !== saved.id);
          const keep = remaining.flatMap((g) => transferLines(g.text));
          let notes = t.work.limitNotes;
          if (prev) notes = removeLines(notes, transferLines(prev.text).join("\n"), keep);
          // Старый формат импорта: убрать прежние строки «N км — ПТ» и «N км ПТ — ...» по этим километрам.
          const kms = new Set(route.brakeKms);
          notes = notes
            .split(/\r?\n/)
            .filter((line) => {
              const m = /^(\d+(?:[,.]\d+)?)\s*км\s*(?:[—–-]\s*)?ПТ(?=$|[\s—–-])/i.exec(line.trim());
              return !(m && kms.has(m[1]));
            })
            .join("\n");
          notes = appendLines(notes, transferBody);
          return {
            ...t,
            work: {
              ...t.work,
              permanentLimits: [
                ...remaining,
                { id: saved.id, name: saved.name, text: saved.text },
              ],
              limitNotes: notes,
            },
          };
        },
        `work.speedImport.${saved.id}`,
      );

      const brakeText = route.brakeLines[0] ?? "нет";
      setImportMsg({
        ok: true,
        text: `Выписка «${name}» ${idx >= 0 ? "обновлена" : "добавлена"} и перенесена в поле ниже. Проба тормозов: ${brakeText}.`,
      });
    } catch (e) {
      setImportMsg({ ok: false, text: e instanceof Error ? e.message : "Не удалось прочитать PDF." });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="stack">
      <TrainPositionCard trip={trip} work={w} setW={setW} />
      <div className="subtabs" role="tablist" aria-label="Подразделы поездной работы">
        {WORK_SUBS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={sub === s.id}
            className={`subtab ${sub === s.id ? "active" : ""}`}
            onClick={() => setSub(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {sub === "train" && (
        <div className="card form">
          <h3>Поезд</h3>
          <label className="field">
            <span className="field-label">Откуда отправляемся</span>
            <input
              value={w.departure || startDeparture}
              onChange={(e) => setW({ departure: e.target.value }, "departure")}
              placeholder="Например, Рыбное"
              maxLength={80}
            />
            <p className="hint">
              {startDeparture
                ? "Станция подставляется из раздела «Начало». Здесь её можно поправить для этой поездки."
                : "Укажите станцию отправления в разделе «Начало» — она появится здесь сама."}
            </p>
          </label>
          <label className="field">
            <span className="field-label">Перегон</span>
            <select
              value={shoulder?.id ?? ""}
              onChange={(e) => pickShoulder(e.target.value)}
              aria-label="Перегон (плечо)"
            >
              <option value="">Не выбрано</option>
              {SHOULDERS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.from} — {s.to}
                </option>
              ))}
            </select>
            <p className="hint">
              Те же плечи, что в разделе «Перегон». Выбор переносится туда и обратно.
            </p>
          </label>
          {shoulder && shoulder.variants.length > 0 && (
            <div className="field">
              <span className="field-label">Путь: через что поедете</span>
              <div className="segments segments-wrap" role="group" aria-label="Путь: через что поедете">
                {shoulder.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`segment ${w.routeVia === v.id ? "active" : ""}`}
                    aria-pressed={w.routeVia === v.id}
                    onClick={() => setW({ routeVia: w.routeVia === v.id ? "" : v.id }, "routeVia")}
                  >
                    {v.title}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(() => {
            const autoTrack = routeTrackText(w.stretchFrom, w.stretchTo, w.routeVia);
            if (!autoTrack && !w.routeTrack.trim()) return null;
            return (
              <label className="field">
                <span className="field-label">Путь следования</span>
                <input
                  value={w.routeTrack.trim() ? w.routeTrack : autoTrack}
                  onChange={(e) => setW({ routeTrack: e.target.value }, "routeTrack")}
                  placeholder="Например, Рыбное — Шиферная: 1 путь"
                  maxLength={300}
                  aria-label="Путь следования"
                />
                <p className="hint">
                  {w.routeTrack.trim()
                    ? "Путь указан вручную. Чтобы вернуть автоматический, очистите поле."
                    : "Подставляется сам по выбранному перегону и пути. Можно поправить вручную."}
                </p>
              </label>
            );
          })()}
          <label className="field">
            <span className="field-label">Номер поезда</span>
            <input
              value={w.trainNumber}
              onChange={(e) => setW({ trainNumber: e.target.value }, "trainNumber")}
              placeholder="Например, 6123"
              maxLength={20}
            />
          </label>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Вес поезда, т</span>
              <input
                value={w.trainWeight}
                onChange={(e) => setTrainNum("trainWeight", e.target.value)}
                inputMode="decimal"
                placeholder="Например, 6200"
                aria-label="Вес поезда, т"
              />
            </label>
            <label className="field">
              <span className="field-label">Длина поезда, усл. ваг.</span>
              <input
                value={w.trainLength}
                onChange={(e) => setTrainNum("trainLength", e.target.value)}
                inputMode="decimal"
                placeholder="Например, 75"
                aria-label="Длина поезда, условных вагонов"
              />
            </label>
          </div>
          <label className="check-line">
            <input
              type="checkbox"
              checked={w.emptyWagons}
              onChange={(e) => setW({ emptyWagons: e.target.checked }, "emptyWagons")}
            />
            <span>Есть порожние вагоны</span>
          </label>
          <p className="hint">
            Если отмечено, при импорте скоростей берутся скорости для порожних вагонов («пор. ваг.»). Если не
            отмечено — эти скорости пропускаются.
          </p>
          <label className="check-line">
            <input
              type="checkbox"
              checked={w.extendedSection}
              onChange={(e) => setW({ extendedSection: e.target.checked }, "extendedSection")}
            />
            <span>Удлинённый участок обслуживания</span>
          </label>
          {earn && (
            <p className="hint">
              Смена: {Math.round((earn.minutes / 60) * 10) / 10} ч (поездные{" "}
              {Math.round((earn.trainMinutes / 60) * 10) / 10} ч, пассажиром{" "}
              {Math.round((earn.passengerMinutes / 60) * 10) / 10} ч) · Заработок: {formatMoney(earn.total)}. Надбавки
              считаются по настройкам в разделе «Заработок».
            </p>
          )}
          <p className="hint">
            Тяжеловесный поезд определяется по весу, длинносоставный — по длине. Удлинённый участок обслуживания
            отмечайте вручную: это участок работы бригады длиннее обычного (свыше 250 км). Если вес и длина не указаны,
            поездка считается одиночным следованием локомотива.
          </p>
        </div>
      )}

      {sub === "stretch" && (
        <StretchSection work={w} setW={setW} />
      )}

      {sub === "stops" && (
        <div className="card form">
          <h3>Остановки</h3>
          <div className="stop-settings">
            <div className="grid-2">
              <label className="field">
                <span className="field-label">Тип поезда</span>
                <select
                  value={w.trainKind}
                  onChange={(e) => setW({ trainKind: e.target.value as StopTrainKind }, "trainKind")}
                  aria-label="Тип поезда для нормы стоянки"
                >
                  <option value="freight">Грузовой</option>
                  <option value="passenger">Пассажирский</option>
                </select>
              </label>
              {w.trainKind === "freight" && (
                <label className="field">
                  <span className="field-label">Профиль пути</span>
                  <select
                    value={w.trackProfile}
                    onChange={(e) => setW({ trackProfile: e.target.value as StopTrackProfile }, "trackProfile")}
                    aria-label="Профиль пути для нормы стоянки"
                  >
                    <option value="plain">Равнинный</option>
                    <option value="mountain">Горный</option>
                  </select>
                </label>
              )}
            </div>
            <label className="check-line">
              <input
                type="checkbox"
                checked={w.coldWeather}
                onChange={(e) => setW({ coldWeather: e.target.checked }, "coldWeather")}
              />
              <span>Мороз (ниже 0 °C): время стоянки ×1,5</span>
            </label>
            <p className="hint">
              Нормы стоянки берутся из справочника. Длина поезда — из раздела «Поезд», вес и длина влияют на норму
              для экстренного торможения.
            </p>
          </div>
          {w.stops.length === 0 ? (
            <div className="stop-card">
              <div className="stop-head">
                <strong>Остановка 1 · станция отправления</strong>
              </div>
              <div className="field">
                <span className="field-label">Станция</span>
                <div className="readonly-value" aria-label="Станция отправления">
                  {departureStation() || "Не заполнена в разделе «Начало»"}
                </div>
              </div>
              <label className="field">
                <span className="field-label">Время отправления</span>
                <input
                  type="time"
                  value=""
                  onChange={(e) => setFirstDeparture(e.target.value)}
                  aria-label="Остановка 1: время отправления"
                />
              </label>
              <p className="hint">Первая остановка — станция отправления из «Начала». Время прибытия у неё не указывается.</p>
            </div>
          ) : (
            <div className="stops-list">
              {w.stops.map((stop, i) => (
                <div key={stop.id} className="stop-card">
                  <div className="stop-head">
                    <strong>
                      Остановка {i + 1}
                      {i === 0 ? " · станция отправления" : ""}
                    </strong>
                    <button
                      type="button"
                      className="btn icon"
                      onClick={() => removeStop(stop.id)}
                      aria-label={`Удалить остановку ${i + 1}`}
                    >
                      <CrossIcon size={16} />
                    </button>
                  </div>
                  {i === 0 ? (
                    <>
                      <div className="field">
                        <span className="field-label">Станция</span>
                        <div className="readonly-value" aria-label="Станция отправления">
                          {departureStation() || "Не заполнена в разделе «Начало»"}
                        </div>
                      </div>
                      <label className="field">
                        <span className="field-label">Время отправления</span>
                        <input
                          type="time"
                          value={stop.departure}
                          onChange={(e) => setFirstDeparture(e.target.value)}
                          aria-label="Остановка 1: время отправления"
                        />
                      </label>
                      <p className="hint">
                        Первая остановка — станция отправления из «Начала». Время прибытия у неё не указывается.
                      </p>
                    </>
                  ) : (
                    <>
                      <label className="field">
                        <span className="field-label">Название остановки</span>
                        <input
                          value={stop.name}
                          onChange={(e) => setStop(stop.id, { name: e.target.value }, "name")}
                          placeholder="Например, Ожерелье"
                          maxLength={80}
                          aria-label={`Остановка ${i + 1}: название`}
                        />
                      </label>
                      <div className="grid-2">
                        <label className="field">
                          <span className="field-label">Время прибытия</span>
                          <input
                            type="time"
                            value={stop.arrival}
                            onChange={(e) => setStopTime(stop, "arrival", e.target.value)}
                            aria-label={`Остановка ${i + 1}: время прибытия`}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Время отправления</span>
                          <input
                            type="time"
                            value={stop.departure}
                            onChange={(e) => setStopTime(stop, "departure", e.target.value)}
                            aria-label={`Остановка ${i + 1}: время отправления`}
                          />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">Вид торможения при остановке</span>
                        <select
                          value={stop.braking}
                          onChange={(e) => setStop(stop.id, { braking: e.target.value as StopBraking }, "braking")}
                          aria-label={`Остановка ${i + 1}: вид торможения`}
                        >
                          {STOP_BRAKING_OPTIONS.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {(() => {
                        const norm = minStopMinutes({
                          braking: stop.braking,
                          kind: w.trainKind,
                          profile: w.trackProfile,
                          trainLength: w.trainLength,
                          cold: w.coldWeather,
                        });
                        return norm ? <StopNormHint norm={norm} stop={stop} /> : null;
                      })()}
                      <label className="field">
                        <span className="field-label">Сколько минут простоял</span>
                        <input
                          value={String(stop.dwell)}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                            setStop(stop.id, { dwell: digits === "" ? 0 : Number(digits) }, "dwell");
                          }}
                          inputMode="numeric"
                          aria-label={`Остановка ${i + 1}: минут простоял`}
                        />
                      </label>
                    </>
                  )}
                  {i === w.stops.length - 1 && i > 0 && (
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={stop.finalArrival}
                        onChange={(e) => setStop(stop.id, { finalArrival: e.target.checked }, "finalArrival")}
                      />
                      <span>Окончательное прибытие</span>
                    </label>
                  )}
                </div>
              ))}
            </div>
          )}
          <button type="button" className="btn secondary btn-add" onClick={addStop}>
            <PlusIcon size={18} />
            <span>Добавить остановку</span>
          </button>
          <p className="hint">
            Первая остановка — станция отправления из «Начала», у неё только время отправления. Минуты простоя
            считаются сами по времени прибытия и отправления, их можно поправить вручную. Выберите вид торможения —
            приложение подскажет, сколько минимум стоять и почему. Галочка «Окончательное прибытие» стоит у последней
            остановки.
          </p>
        </div>
      )}

      {sub === "limits" && (
        <div className="card form">
          <h3>Ограничения скорости и пробы тормозов</h3>

          <button
            type="button"
            className="btn secondary btn-add perm-toggle"
            aria-expanded={limitsOpen}
            onClick={() => setLimitsOpen((v) => !v)}
          >
            <ChevronDownIcon size={18} />
            <span>Постоянные выписки скоростей</span>
            {w.permanentLimits.length > 0 && (
              <span className="perm-count" aria-label={`Включено выписок: ${w.permanentLimits.length}`}>
                {w.permanentLimits.length}
              </span>
            )}
          </button>

          {limitsOpen && (
            <div className="perm-panel">
              <p className="hint">
                Сохранённые выписки скоростей. Отметьте нужные — их строки перенесутся в поле ниже и станут
                розовыми. Временные ограничения впишите там же вручную.
              </p>

              <div className="speed-import">
                <p className="hint">
                  Пока поддерживается только перегон Рыбное — Бекасово (через Воскресенск).
                </p>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleSpeedPdf(file);
                  }}
                />
                <button
                  type="button"
                  className="btn secondary btn-add"
                  disabled={importing}
                  onClick={() => importInputRef.current?.click()}
                >
                  {importing ? "Читаю PDF…" : "Импорт из PDF выписки скоростей"}
                </button>
                {importMsg && (
                  <p
                    className={`speed-import-msg ${importMsg.ok ? "ok" : "err"}`}
                    role={importMsg.ok ? "status" : "alert"}
                  >
                    {importMsg.text}
                  </p>
                )}
                <p className="hint">
                  PDF читается целиком, но в список попадает только выписка по выбранному перегону и пути из
                  раздела «Поезд» — она сразу переносится в поле ниже. Из проб тормозов берётся первая по ходу от
                  станции отправления.{" "}
                  {w.emptyWagons
                    ? "Галка «Есть порожние вагоны» стоит: берутся скорости для порожних вагонов, строки «гружёным» пропускаются."
                    : "Галка «Есть порожние вагоны» снята: строки «пор.ваг.» пропускаются."}
                </p>
              </div>

              {groups.length > 0 && (
                <button type="button" className="btn secondary btn-add" onClick={removeAllGroups}>
                  <TrashIcon size={18} />
                  <span>Удалить все группы</span>
                </button>
              )}

              {allGroups.length === 0 ? (
                <p className="hint">Групп пока нет. Создайте первую кнопкой «Добавить группу».</p>
              ) : (
                <div className="perm-groups">
                  {allGroups.map((g) => {
                    const active = w.permanentLimits.some((p) => p.id === g.id);
                    const src = g.missing ? undefined : groups.find((x) => x.id === g.id);
                    return (
                      <div className={`perm-group ${active ? "active" : ""}`} key={g.id}>
                        <div className="perm-group-main">
                          <label className="check-line">
                            <input type="checkbox" checked={active} onChange={() => togglePermanent(g)} />
                            <span className="perm-group-name">{g.name}</span>
                          </label>
                          {src && (
                            <div className="item-actions">
                              <button
                                type="button"
                                className="btn icon"
                                onClick={() => openGroupForm(src)}
                                aria-label={`Редактировать группу «${g.name}»`}
                              >
                                <PencilIcon size={17} />
                              </button>
                              <button
                                type="button"
                                className="btn icon"
                                onClick={() => removeGroup(src)}
                                aria-label={`Удалить группу «${g.name}»`}
                              >
                                <TrashIcon size={18} />
                              </button>
                            </div>
                          )}
                        </div>
                        {(() => {
                          const lines = g.text.split(/\r?\n/).filter((l) => l.trim());
                          const expanded = expandedGroups.has(g.id);
                          const shown = expanded || lines.length <= 5 ? lines : lines.slice(0, 5);
                          return (
                            <>
                              <p className="perm-group-text">{shown.join("\n")}</p>
                              {lines.length > 5 && (
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() =>
                                    setExpandedGroups((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(g.id)) next.delete(g.id);
                                      else next.add(g.id);
                                      return next;
                                    })
                                  }
                                >
                                  {expanded ? "Свернуть" : `Развернуть (${lines.length - 5} ещё)`}
                                </button>
                              )}
                            </>
                          );
                        })()}
                        {g.missing && (
                          <span className="perm-group-note">
                            Группы нет в списке — ограничение сохранено в поездке.
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {!groupFormOpen ? (
                <button type="button" className="btn secondary btn-add" onClick={() => openGroupForm()}>
                  <PlusIcon size={18} />
                  <span>Добавить группу</span>
                </button>
              ) : (
                <div className="save-crew perm-form">
                  <label className="field">
                    <span className="field-label">Название группы</span>
                    <input
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="Например, Рыбное — Бекасово"
                      aria-label="Название группы ограничений"
                      maxLength={LIMIT_GROUP_NAME_MAX}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Ограничения</span>
                    <textarea
                      value={groupText}
                      onChange={(e) => setGroupText(e.target.value)}
                      placeholder={"Например:\n142,1 км 60\n158,9 км 40"}
                      aria-label="Текст группы ограничений"
                      rows={6}
                      maxLength={LIMIT_GROUP_TEXT_MAX}
                    />
                  </label>
                  <p className="hint">
                    Пишите по одному ограничению в строке. Группу можно включить в любой поездке.
                  </p>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={saveGroup}
                      disabled={!groupName.trim() || !groupText.trim()}
                    >
                      {groupId ? "Сохранить изменения" : "Сохранить группу"}
                    </button>
                    <button type="button" className="btn secondary" onClick={resetGroupForm}>
                      Отмена
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="field">
            <span className="field-label">Ограничения скорости и пробы тормозов</span>
            <HighlightTextarea
              value={w.limitNotes}
              marks={w.limitNotesMarks}
              baseMarks={autoLimitMarks(w.limitNotes, permanentLines)}
              onChange={(nextValue, nextMarks) =>
                setW({ limitNotes: nextValue, limitNotesMarks: nextMarks }, "limitNotes")
              }
              rows={8}
              placeholder={
                "Например:\n142 км — 60 км/ч до отмены\n14:20, ст. Ожерелье — Проба тормозов, тормоза действуют"
              }
              ariaLabel="Ограничения скорости и пробы тормозов"
            />
          </div>
          {w.limitNotes.trim() !== "" && (
            <div className="limit-checks">
              <span className="field-label">Проследование ограничений</span>
              {w.limitNotes
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean)
                .map((line, i) => {
                  const when = w.limitChecked?.[line];
                  const checked = Boolean(when);
                  return (
                    <label className="check-line" key={`${i}-${line}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = { ...(w.limitChecked || {}) };
                          if (checked) delete next[line];
                          else
                            next[line] = new Date().toLocaleTimeString("ru-RU", {
                              hour: "2-digit",
                              minute: "2-digit",
                            });
                          setW({ limitChecked: next }, "limitChecked");
                        }}
                        aria-label={`Проследовали: ${line}`}
                      />
                      <span
                        style={{
                          textDecoration: checked ? "line-through" : "none",
                          opacity: checked ? 0.65 : 1,
                        }}
                      >
                        {line}
                      </span>
                      {checked && <span className="muted"> — {when}</span>}
                    </label>
                  );
                })}
            </div>
          )}
          <p className="hint">
            Цвета ставятся сами: розовый — километры, пикеты и скорости в строках из включённых постоянных выписок
            скоростей; синий — ограничения по станции и по перегону; зелёный — строки со словами ПТ, ЗПТ, Проба или
            Проба тормозов; жёлтый — то, что вписали вручную; оранжевый — временные ограничения. Ограничения скорости
            90 не выделяются. Пробу тормозов без нужных слов можно отметить вручную: выделите текст и нажмите кружок
            цвета. Пишите каждое ограничение и пробу с новой строки. Выделение сохраняется вместе с поездкой и
            попадает в отчёт.
          </p>
        </div>
      )}

      {sub === "remarks" && (
        <div className="card form">
          <h3>Замечания и приказы по поездке</h3>
          <textarea
            value={w.remarks}
            onChange={(e) => setW({ remarks: e.target.value }, "remarks")}
            rows={6}
            placeholder="Например: 14:05, приказ № 12 — позднее отправление; приказ № 15 — следование пассажиром до Ожерелья"
            aria-label="Замечания и приказы по поездке"
          />
          <p className="hint">
            Записывайте сюда приказы и замечания по поездке: позднее отправление, следование пассажиром, позднее
            проследование КП и подобное. Данные сохраняются автоматически и попадают в отчёт.
          </p>
        </div>
      )}
    </div>
  );
}

/* ===== Сдача ===== */

function SurrenderTab({ trip, commit }: TabProps) {
  const s = trip.surrender;
  const a = trip.acceptance;
  const sme = trip.start.sme;
  const setS = (patch: Partial<TripSurrender>, key: string) =>
    commit((t) => ({ ...t, surrender: { ...t.surrender, ...patch } }), `surrender.${key}`);
  const setP = (patch: Partial<TripPassenger>, key: string) =>
    commit(
      (t) => ({
        ...t,
        surrender: { ...t.surrender, passenger: { ...t.surrender.passenger, ...patch } },
      }),
      `surrender.passenger.${key}`,
    );
  const setMeter = (which: "meter" | "recuperation", field: keyof MeterValues, value: string) =>
    commit(
      (t) => ({
        ...t,
        surrender: { ...t.surrender, [which]: { ...t.surrender[which], [field]: value } },
      }),
      `surrender.${which}.${field}`,
    );

  const scenarioGroups = withOnTracksGroup(groupNormScenarios(surrenderNorms), ON_TRACKS_SURRENDER);
  const onTracks = s.normScenario === ON_TRACKS_SURRENDER;
  const normDevice = trip.start.recordingDevice === "лента" ? "лента" : "кассета";
  const norm = onTracks
    ? undefined
    : surrenderNorms.find(
        (n) =>
          n.scenario === s.normScenario && n.device === normDevice && n.sections === trip.start.sections,
      );
  const handoverOk = (() => {
    const d = new Date(s.handoverAt);
    return Boolean(s.handoverAt) && !Number.isNaN(d.getTime());
  })();
  const arrival = onTracks ? finalArrivalTime(trip) : "";
  const arrivalEnd = addMinutesToTime(arrival, ON_TRACKS_MINUTES);
  const applyNorm = () => {
    if (onTracks) {
      if (!arrivalEnd) return;
      const handoverAt = combineShiftDateTime(trip, arrivalEnd);
      if (!handoverAt) return;
      setS({ startTime: arrival, endTime: arrivalEnd, handoverAt }, "norm");
      return;
    }
    if (!norm) return;
    const anchor = new Date(s.handoverAt);
    if (!s.handoverAt || Number.isNaN(anchor.getTime())) return;
    const fmt = (d: Date) =>
      `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const before = (mins: number) => fmt(new Date(anchor.getTime() - mins * 60000));
    // Норма считается назад от окончания работы (дата и время сдачи).
    const endTime = before(norm.handoverToEnd);
    const startTime = before(norm.handoverToEnd + norm.handover);
    const kpInTime = before(norm.handoverToEnd + norm.handover + norm.kpToHandoverStart);
    setS({ startTime, endTime, kpInTime, kpInOnTracks: false }, "norm");
  };

  // Сдача на путях: время считается само по окончательному прибытию.
  useEffect(() => {
    if (!onTracks || !arrivalEnd) return;
    const handoverAt = combineShiftDateTime(trip, arrivalEnd);
    if (!handoverAt) return;
    if (s.startTime === arrival && s.endTime === arrivalEnd && s.handoverAt === handoverAt) return;
    setS({ startTime: arrival, endTime: arrivalEnd, handoverAt }, "norm");
  });

  return (
    <div className="stack">
      <div className="card form">
        <h3>Норма ПЗВ</h3>
        <label className="field">
          <span className="field-label">Сценарий сдачи</span>
          <select
            value={s.normScenario}
            onChange={(e) => setS({ normScenario: e.target.value }, "normScenario")}
            aria-label="Сценарий сдачи"
          >
            <option value="">Не выбрано</option>
            {scenarioGroups.map((g) => (
              <optgroup key={g.station} label={g.station}>
                {g.scenarios.map((scenario) => (
                  <option key={scenario} value={scenario}>
                    {scenario}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {!onTracks && (
          <p className="hint">
            Устройство: {normDevice}; секций: {trip.start.sections}. Норма берётся из таблицы ТЧЭ-38.
          </p>
        )}
        {s.normScenario && !onTracks && !norm && (
          <p className="cloud-msg err" role="alert">
            Для этого сценария нет нормы при устройстве «{trip.start.recordingDevice || "не выбрано"}» и{" "}
            {trip.start.sections} секц. Проверьте устройство и число секций в начале поездки.
          </p>
        )}
        {norm && (
          <p className="hint">
            КП: +{norm.arrivalToKp} мин от прибытия; сдача: {norm.handover} мин; окончание работы: +
            {norm.arrivalToEnd} мин от прибытия.
          </p>
        )}
        {onTracks && (
          <p className="hint">
            Сдача на путях занимает {ON_TRACKS_MINUTES} мин от момента окончательного прибытия на станцию.
          </p>
        )}
        {onTracks && arrivalEnd && (
          <p className="hint">
            Окончательное прибытие: {arrival}; начало сдачи: {arrival}; конец сдачи: {arrivalEnd}.
          </p>
        )}
        {onTracks && !arrivalEnd && (
          <p className="hint">
            Укажите время прибытия последней остановки в «Поездной работе» (галочка «Окончательное прибытие»).
          </p>
        )}
        {!onTracks && !handoverOk && (
          <p className="hint">Укажите дату и время сдачи ниже, чтобы рассчитать время сдачи по норме.</p>
        )}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={applyNorm}
          disabled={onTracks ? !arrivalEnd : !norm || !handoverOk}
        >
          Рассчитать по норме
        </button>
      </div>

      <div className="card form">
        <h3>Сдача</h3>
        <label className="field">
          <span className="field-label">Дата и время сдачи</span>
          <input
            type="datetime-local"
            value={s.handoverAt}
            onChange={(e) => setS({ handoverAt: e.target.value }, "handoverAt")}
            aria-label="Дата и время сдачи"
          />
        </label>
        <div className="field">
          <span className="field-label">Дата и время явки</span>
          <div className="readonly-value" aria-label="Дата и время явки">
            {formatReportAt(trip.start.reportAt) || "Не заполнено"}
          </div>
        </div>
        {workedMinutes(trip) !== null && (
          <div className="field">
            <span className="field-label">Отработано за смену</span>
            <div className="readonly-value" aria-label="Отработано за смену">
              {formatDuration(workedMinutes(trip) ?? null)}
            </div>
          </div>
        )}
        {(() => {
          const start = new Date(trip.start.reportAt);
          const end = new Date(s.handoverAt);
          if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
          if (end.getTime() > start.getTime()) return null;
          return (
            <p className="cloud-msg err" role="alert">
              Время сдачи раньше времени явки. Проверьте дату и время сдачи.
            </p>
          );
        })()}
      </div>

      <div className="card form">
        <h3>Время сдачи</h3>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Начало сдачи</span>
            <input
              type="time"
              value={s.startTime}
              onChange={(e) => setS({ startTime: e.target.value }, "startTime")}
            />
          </label>
          <label className="field">
            <span className="field-label">Конец сдачи</span>
            <input type="time" value={s.endTime} onChange={(e) => setS({ endTime: e.target.value }, "endTime")} />
          </label>
        </div>
        <KpField
          label="Проследование КП при заходе"
          time={s.kpInTime}
          onTracks={s.kpInOnTracks}
          onTime={(v) => setS({ kpInTime: v }, "kpInTime")}
          onTracksChange={(v) => setS({ kpInOnTracks: v }, "kpInTracks")}
        />
        <p className="hint">Нажмите «На путях», если КП на путях. Тогда время не нужно.</p>
      </div>

      <div className="card form">
        <h3>Счётчики электроэнергии</h3>
        <div className="list-rows">
          <MeterBlock
            title="Основной счётчик"
            checked={s.meterChecked}
            values={s.meter}
            showSecond={sme}
            previous={a.meter}
            onCheck={(v) => setS({ meterChecked: v }, "meterChecked")}
            onValue={(f, v) => setMeter("meter", f, v)}
          />
          <MeterBlock
            title="Рекуперация"
            checked={s.recuperationChecked}
            values={s.recuperation}
            showSecond={sme}
            previous={a.recuperation}
            onCheck={(v) => setS({ recuperationChecked: v }, "recupChecked")}
            onValue={(f, v) => setMeter("recuperation", f, v)}
          />
        </div>
      </div>

      <div className="card form">
        <h3>Ручные тормоза</h3>
        <div className="check-row">
          <span className="check-label">Ручные тормоза затянуты</span>
          <CheckToggle
            value={s.handBrakes}
            onChange={(v) => setS({ handBrakes: v }, "handBrakes")}
            label="Ручные тормоза затянуты"
          />
        </div>
        <div className="counter-row">
          <span className="check-label">Количество ручных тормозов, шт.</span>
          <Counter
            value={s.handBrakesCount}
            onChange={(v) => setS({ handBrakesCount: v }, "handBrakesCount")}
            label="Количество ручных тормозов"
          />
        </div>
      </div>

      <div className="card form">
        <h3>Закрепление состава</h3>
        <div className="check-row">
          <span className="check-label">Состав закреплён</span>
          <CheckToggle
            value={s.trainSecured}
            onChange={(v) => setS({ trainSecured: v }, "trainSecured")}
            label="Состав закреплён"
          />
        </div>
        <div className="counter-row">
          <span className="check-label">Тормозных башмаков, шт.</span>
          <Counter
            value={s.shoesCount}
            onChange={(v) => setS({ shoesCount: v }, "shoesCount")}
            label="Тормозные башмаки"
          />
        </div>
        <label className="field">
          <span className="field-label">Номера башмаков</span>
          <input
            value={s.shoeNumbers}
            onChange={(e) => setS({ shoeNumbers: e.target.value }, "shoeNumbers")}
            placeholder="Например, 1, 2, 3, 4"
            maxLength={120}
          />
        </label>
      </div>

      <div className="card form">
        <h3>Следование пассажиром</h3>
        <label className="check-line">
          <input
            type="checkbox"
            checked={s.passengerOnly}
            onChange={(e) => setS({ passengerOnly: e.target.checked }, "passengerOnly")}
          />
          <span>Вся поездка — только следование пассажиром</span>
        </label>
        <label className="field">
          <span className="field-label">Номер поезда</span>
          <input
            value={s.passenger.trainNumber}
            onChange={(e) => setP({ trainNumber: e.target.value }, "trainNumber")}
            placeholder="Например, 6123"
            maxLength={20}
          />
        </label>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Время отправления</span>
            <input
              type="time"
              value={s.passenger.departTime}
              onChange={(e) => setP({ departTime: e.target.value }, "departTime")}
            />
          </label>
          <label className="field">
            <span className="field-label">Время прибытия</span>
            <input
              type="time"
              value={s.passenger.arriveTime}
              onChange={(e) => setP({ arriveTime: e.target.value }, "arriveTime")}
            />
          </label>
        </div>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">Станция отправления</span>
            <input
              value={s.passenger.departStation}
              onChange={(e) => setP({ departStation: e.target.value }, "departStation")}
              placeholder="Например, Бекасово"
              maxLength={80}
            />
          </label>
          <label className="field">
            <span className="field-label">Станция прибытия</span>
            <input
              value={s.passenger.arriveStation}
              onChange={(e) => setP({ arriveStation: e.target.value }, "arriveStation")}
              placeholder="Например, Рыбное"
              maxLength={80}
            />
          </label>
        </div>
        <p className="hint">
          Время в пути считается пассажирскими часами. Если время прибытия раньше времени отправления, поездка идёт через полночь. Часы внутри смены считаются один раз и не прибавляются к смене повторно, а время после сдачи входит в доход дополнительно.
          {s.passengerOnly
            ? " Вся поездка считается следованием пассажиром: поездные часы не начисляются."
            : ""}
        </p>
      </div>
    </div>
  );
}

/* ===== Экипажная часть ===== */

function GearTab({ trip, commit }: TabProps) {
  return (
    <div className="card form">
      <h3>Осмотр экипажной части</h3>
      <div className="check-row">
        <span className="check-label">Осмотр экипажной части</span>
        <CheckToggle
          value={trip.runningGear}
          onChange={(v) => commit((t) => ({ ...t, runningGear: v }), "gear")}
          label="Осмотр экипажной части"
        />
      </div>
      <p className="hint">✓ — осмотрено, ✗ — есть замечания. Нажмите на выбранную отметку, чтобы снять её.</p>
    </div>
  );
}

