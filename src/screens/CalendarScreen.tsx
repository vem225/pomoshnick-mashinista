import { useEffect, useMemo, useState } from "react";
import { BackIcon, ChevronDownIcon } from "../components/icons";
import { crewPersonText, loadCrews, type Crew } from "../lib/crews";
import { formatDuration, loadTrips, pairDuration, splitReportAt, tripRoute, type Trip } from "../lib/trips";
import {
  formatMoney,
  loadEarnings,
  manualShiftEarnings,
  monthKey,
  monthRange,
  normForMonth,
  periodStats,
  saveEarnings,
  tripEarnings,
  withMonthNorm,
  type EarningsSettings,
  type TripEarnings,
} from "../lib/earnings";
import {
  emptyManualShift,
  loadManualShifts,
  saveManualShifts,
  type ManualShift,
  type PassengerLeg,
} from "../lib/manualShifts";
import TripEditor from "./TripEditor";

type View = { kind: "calendar" } | { kind: "edit"; tripId: string };

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Ключ дня в местном времени: YYYY-MM-DD. */
function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Дата и время поездки для календаря: дата явки, а если её нет — дата сдачи. */
function tripDay(trip: Trip): { date: string; time: string } {
  const report = splitReportAt(trip.start.reportAt);
  if (report.date) return report;
  const handover = splitReportAt(trip.surrender.handoverAt);
  if (handover.date) return handover;
  return { date: "", time: trip.surrender.passenger.departTime };
}

function dayTrips(trips: Trip[], key: string): Trip[] {
  return trips
    .filter((t) => tripDay(t).date === key)
    .sort((a, b) => tripDay(a).time.localeCompare(tripDay(b).time));
}

function dayManual(shifts: ManualShift[], key: string): ManualShift[] {
  return shifts
    .filter((s) => s.date === key)
    .sort((a, b) => a.reportTime.localeCompare(b.reportTime));
}

function shiftTitle(trip: Trip): string {
  const dir = trip.direction === "return" ? "Поездка обратно" : "Поездка туда";
  const loco = [trip.start.locomotive, trip.start.locomotiveNumber].filter(Boolean).join(" ");
  return loco ? `${dir} · ${loco}` : dir;
}

function NormInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(() => String(value));
  return (
    <input
      className="cal-norm-input"
      value={text}
      inputMode="decimal"
      aria-label="Норма часов за месяц"
      onChange={(e) => {
        const clean = e.target.value.replace(/[^\d.,]/g, "").slice(0, 6);
        setText(clean);
        const n = Number(clean.replace(",", "."));
        if (Number.isFinite(n) && n > 0) onChange(n);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

function formatRate(value: number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
}

function ShiftPayDetails({ e, earn }: { e: TripEarnings; earn: EarningsSettings }) {
  const rate = `${formatRate(earn.hourlyRate)} ₽/ч`;
  const hours = (min: number) => `${formatRate(min / 60)} ч`;
  const rows: { label: string; calc: string; sum: number }[] = [];

  rows.push({
    label: "По ставке",
    calc: `${hours(e.minutes)} × ${rate}`,
    sum: e.base,
  });
  if (e.night > 0) {
    rows.push({
      label: `Ночные, ${formatPercent(earn.nightPercent)}%`,
      calc: `${hours(e.nightMinutes)} × ${rate} × ${formatPercent(earn.nightPercent)}%`,
      sum: e.night,
    });
  }
  if (e.singleLocoPay > 0) {
    rows.push({
      label: `Одиночный локомотив, ${formatPercent(earn.singleLocoPercent)}%`,
      calc: `${hours(e.trainMinutes)} × ${rate} × ${formatPercent(earn.singleLocoPercent)}%`,
      sum: e.singleLocoPay,
    });
  }
  if (e.hazard > 0) {
    rows.push({
      label: `Вредность, ${formatPercent(earn.hazardPercent)}%`,
      calc: `${hours(e.trainMinutes)} × ${rate} × ${formatPercent(earn.hazardPercent)}%`,
      sum: e.hazard,
    });
  }
  if (e.extendedPay > 0) {
    rows.push({
      label: `Удлинённый участок, ${formatPercent(earn.extendedPercent)}%`,
      calc: `${hours(e.trainMinutes)} × ${rate} × ${formatPercent(earn.extendedPercent)}%`,
      sum: e.extendedPay,
    });
  }
  if (e.heavyPay > 0) {
    rows.push({
      label: `Тяжеловесный / длинносоставный, ${formatPercent(earn.heavyPercent)}%`,
      calc: `${hours(e.trainMinutes)} × ${rate} × ${formatPercent(earn.heavyPercent)}%`,
      sum: e.heavyPay,
    });
  }

  return (
    <div className="pay-details">
      <div className="row">
        <span className="muted">Время смены</span>
        <span>{formatDuration(e.minutes)}</span>
      </div>
      <div className="row">
        <span className="muted">Поездная работа</span>
        <span>{formatDuration(e.trainMinutes)}</span>
      </div>
      {e.passengerMinutes > 0 && (
        <div className="row">
          <span className="muted">Следование пассажиром</span>
          <span>{formatDuration(e.passengerMinutes)}</span>
        </div>
      )}
      {e.nightMinutes > 0 && (
        <div className="row">
          <span className="muted">Ночные часы (00:00–06:00)</span>
          <span>{formatDuration(Math.round(e.nightMinutes))}</span>
        </div>
      )}
      {e.passengerMinutes > 0 && (
        <p className="hint pay-hint">
          Поездная работа — первые 12 ч смены, остальное время — следование пассажиром. Часы следования
          пассажиром внутри смены считаются один раз и не прибавляются к смене повторно. Время следования
          пассажиром после сдачи добавляется к пассажирским часам.
        </p>
      )}
      <div className="pay-rows">
        {rows.map((r) => (
          <div className="pay-row" key={r.label}>
            <span className="pay-row-main">
              <strong>{r.label}</strong>
              <span className="muted small">{r.calc}</span>
            </span>
            <span className="pay-row-sum">{formatMoney(r.sum)}</span>
          </div>
        ))}
      </div>
      <div className="row pay-total">
        <strong>Итого за смену</strong>
        <strong>{formatMoney(e.total)}</strong>
      </div>
    </div>
  );
}

function shiftSubtitle(trip: Trip): string {
  const crew = [
    trip.start.crew.tchm.name.trim() && `ТЧМ ${crewPersonText(trip.start.crew.tchm.name, trip.start.crew.tchm.tab)}`,
    trip.start.crew.tchmp.name.trim() && `ТЧМП ${crewPersonText(trip.start.crew.tchmp.name, trip.start.crew.tchmp.tab)}`,
  ].filter(Boolean);
  return crew.join(" · ");
}

function ManualShiftForm({
  initial,
  isNew,
  crews,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: ManualShift;
  isNew: boolean;
  crews: Crew[];
  onSave: (shift: ManualShift) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const [shift, setShift] = useState<ManualShift>(initial);
  const set = (patch: Partial<ManualShift>) => setShift((s) => ({ ...s, ...patch }));
  const duration = pairDuration(shift.reportTime, shift.handoverTime);
  const timesFilled = shift.reportTime !== "" && shift.handoverTime !== "";
  const timesOk = timesFilled && duration !== null && duration > 0;
  const legDuration = (leg: PassengerLeg) => pairDuration(leg.departTime, leg.arriveTime);
  const toDur = legDuration(shift.passengerTo);
  const backDur = legDuration(shift.passengerBack);
  const passengerOk = (toDur !== null && toDur > 0) || (backDur !== null && backDur > 0);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(shift.date);
  const canSave = dateOk && (timesOk || passengerOk);
  const totalDuration = timesOk ? duration : (toDur && toDur > 0 ? toDur : 0) + (backDur && backDur > 0 ? backDur : 0);
  const setLeg = (which: "passengerTo" | "passengerBack", patch: Partial<PassengerLeg>) =>
    setShift((s) => ({ ...s, [which]: { ...s[which], ...patch } }));

  const legFields = (
    which: "passengerTo" | "passengerBack",
    title: string,
    prefix: string,
  ) => (
    <div className="field">
      <span className="field-label">{title}</span>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">Отправление</span>
          <input
            type="time"
            value={shift[which].departTime}
            onChange={(e) => setLeg(which, { departTime: e.target.value })}
            aria-label={`${prefix}: отправление`}
          />
        </label>
        <label className="field">
          <span className="field-label">Прибытие</span>
          <input
            type="time"
            value={shift[which].arriveTime}
            onChange={(e) => setLeg(which, { arriveTime: e.target.value })}
            aria-label={`${prefix}: прибытие`}
          />
        </label>
      </div>
    </div>
  );

  return (
    <div className="manual-form">
      <h4 className="manual-form-title">{isNew ? "Новая смена" : "Смена вручную"}</h4>
      <label className="field">
        <span className="field-label">Дата смены</span>
        <input
          type="date"
          value={shift.date}
          onChange={(e) => set({ date: e.target.value })}
          aria-label="Дата смены"
        />
      </label>
      <label className="field">
        <span className="field-label">Название смены</span>
        <input
          value={shift.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="Например, Поездка туда"
          maxLength={80}
        />
      </label>
      <label className="field">
        <span className="field-label">Локомотивная бригада</span>
        <input
          value={shift.crew}
          onChange={(e) => set({ crew: e.target.value })}
          placeholder="Например, ТЧМ Иванов, ТЧМП Петров"
          maxLength={120}
        />
      </label>
      {crews.length > 0 && (
        <div className="chips">
          {crews.map((c) => {
            const people = [
              c.tchmName.trim() && `ТЧМ ${crewPersonText(c.tchmName, c.tchmTab)}`,
              c.tchmpName.trim() && `ТЧМП ${crewPersonText(c.tchmpName, c.tchmpTab)}`,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <button
                key={c.id}
                type="button"
                className="chip"
                onClick={() => set({ crew: people || c.name })}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      )}
      <label className="check-line">
        <input
          type="checkbox"
          checked={shift.passengerOnly}
          onChange={(e) => set({ passengerOnly: e.target.checked })}
        />
        <span>Только следование пассажиром (без поездной работы)</span>
      </label>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">Время явки</span>
          <input
            type="time"
            value={shift.reportTime}
            onChange={(e) => set({ reportTime: e.target.value })}
            aria-label="Время явки"
          />
        </label>
        <label className="field">
          <span className="field-label">Время сдачи</span>
          <input
            type="time"
            value={shift.handoverTime}
            onChange={(e) => set({ handoverTime: e.target.value })}
            aria-label="Время сдачи"
          />
        </label>
      </div>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">Вес поезда, т</span>
          <input
            value={shift.trainWeight}
            onChange={(e) => set({ trainWeight: e.target.value.replace(/[^\d.,]/g, "").slice(0, 8) })}
            inputMode="decimal"
            placeholder="Например, 6200"
            aria-label="Вес поезда, т"
          />
        </label>
        <label className="field">
          <span className="field-label">Длина поезда, усл. ваг.</span>
          <input
            value={shift.trainLength}
            onChange={(e) => set({ trainLength: e.target.value.replace(/[^\d.,]/g, "").slice(0, 6) })}
            inputMode="decimal"
            placeholder="Например, 75"
            aria-label="Длина поезда, условных вагонов"
          />
        </label>
      </div>
      <label className="check-line">
        <input
          type="checkbox"
          checked={shift.extendedSection}
          onChange={(e) => set({ extendedSection: e.target.checked })}
        />
        <span>Удлинённый участок обслуживания</span>
      </label>
      {legFields("passengerTo", "Следование пассажиром: туда", "Туда")}
      {legFields("passengerBack", "Следование пассажиром: обратно", "Обратно")}
      <p className="hint">
        {shift.passengerOnly
          ? "Вся смена считается следованием пассажиром. Время можно указать в полях следования пассажиром."
          : "Заработок по часам: первые 12 ч поездной работы, следование пассажиром внутри смены — пассажирские часы без повторного счёта."}{" "}
        Ночные и другие надбавки — из «Настроек» → «Заработок». Вес и длина поезда — для тяжеловесного и длинносоставного. Если не указаны ни вес, ни длина, смена считается одиночным следованием локомотива. Если время сдачи раньше времени явки, смена заканчивается на следующий день.
      </p>
      {canSave && totalDuration > 0 ? (
        <p className="hint">Длительность смены: {formatDuration(totalDuration)}.</p>
      ) : (
        <p className="hint">
          {!dateOk
            ? "Укажите дату смены."
            : timesFilled
              ? "Время сдачи совпадает с временем явки. Укажите время явки и сдачи или время следования пассажиром."
              : "Укажите время явки и сдачи (или время следования пассажиром), чтобы сохранить смену и посчитать заработок."}
        </p>
      )}
      <div className="row-actions">
        <button type="button" className="btn primary" onClick={() => onSave(shift)} disabled={!canSave}>
          Сохранить
        </button>
        <button type="button" className="btn secondary" onClick={onCancel}>
          Отмена
        </button>
        {!isNew && (
          <button type="button" className="btn danger" onClick={onDelete}>
            Удалить
          </button>
        )}
      </div>
    </div>
  );
}

export default function CalendarScreen({ onEditingChange }: { onEditingChange?: (editing: boolean) => void }) {
  const [view, setView] = useState<View>({ kind: "calendar" });
  const [trips, setTrips] = useState<Trip[]>(() => loadTrips());
  const [earn, setEarn] = useState(() => loadEarnings());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selected, setSelected] = useState(() => dateKey(new Date()));
  const [openPay, setOpenPay] = useState<Record<string, boolean>>({});
  const togglePay = (id: string) => setOpenPay((prev) => ({ ...prev, [id]: !prev[id] }));
  const [manualShifts, setManualShifts] = useState<ManualShift[]>(() => loadManualShifts());
  const [editingShift, setEditingShift] = useState<ManualShift | null>(null);
  const [crews] = useState<Crew[]>(() => loadCrews());

  const updateManual = (next: ManualShift[]) => {
    setManualShifts(next);
    saveManualShifts(next);
  };

  const saveShift = (shift: ManualShift) => {
    const exists = manualShifts.some((s) => s.id === shift.id);
    updateManual(
      exists ? manualShifts.map((s) => (s.id === shift.id ? shift : s)) : [...manualShifts, shift],
    );
    setEditingShift(null);
    // Показываем в календаре тот день, на который сохранена смена.
    if (/^\d{4}-\d{2}-\d{2}$/.test(shift.date)) {
      const d = new Date(`${shift.date}T00:00:00`);
      if (!Number.isNaN(d.getTime())) {
        setSelected(shift.date);
        setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
      }
    }
  };

  const removeShift = (id: string) => {
    if (!window.confirm("Удалить эту смену?")) return;
    updateManual(manualShifts.filter((s) => s.id !== id));
    setEditingShift(null);
  };

  useEffect(() => {
    onEditingChange?.(view.kind === "edit");
  }, [view, onEditingChange]);

  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);

  const now = new Date();
  const todayKey = dateKey(now);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const dayCounts = useMemo(() => {
    const map = new Map<string, number>();
    const add = (date: string) => {
      if (date) map.set(date, (map.get(date) ?? 0) + 1);
    };
    for (const trip of trips) add(tripDay(trip).date);
    for (const shift of manualShifts) add(shift.date);
    return map;
  }, [trips, manualShifts]);

  const cells = useMemo(() => {
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7; // неделя с понедельника
    const start = new Date(year, month, 1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { date: d, key: dateKey(d), inMonth: d.getMonth() === month };
    });
  }, [year, month]);

  const selectedDate = new Date(`${selected}T00:00:00`);
  const selectedTitle = Number.isNaN(selectedDate.getTime())
    ? selected
    : capitalize(selectedDate.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  const selectedShifts = useMemo(() => dayTrips(trips, selected), [trips, selected]);
  const selectedManual = useMemo(() => dayManual(manualShifts, selected), [manualShifts, selected]);
  const dayItems = useMemo(() => {
    const items: (
      | { kind: "trip"; time: string; trip: Trip }
      | { kind: "manual"; time: string; shift: ManualShift }
    )[] = [
      ...selectedShifts.map((trip) => ({ kind: "trip" as const, time: tripDay(trip).time, trip })),
      ...selectedManual.map((shift) => ({ kind: "manual" as const, time: shift.reportTime, shift })),
    ];
    return items.sort((a, b) => a.time.localeCompare(b.time));
  }, [selectedShifts, selectedManual]);
  const monthTitle = capitalize(cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }));
  const monthStats = useMemo(() => {
    const range = monthRange(year, month);
    return periodStats(trips, earn, range.from, range.to, manualShifts);
  }, [trips, earn, year, month, manualShifts]);
  // Аванс — с 1 по 14 число, зарплата — с 15 числа до конца месяца.
  const advanceStats = useMemo(() => {
    const range = monthRange(year, month);
    return periodStats(trips, earn, range.from, `${monthKey(year, month)}-14`, manualShifts);
  }, [trips, earn, year, month, manualShifts]);
  const salaryStats = useMemo(() => {
    const range = monthRange(year, month);
    return periodStats(trips, earn, `${monthKey(year, month)}-15`, range.to, manualShifts);
  }, [trips, earn, year, month, manualShifts]);
  const dayStats = useMemo(
    () => periodStats(selectedShifts, earn, undefined, undefined, selectedManual),
    [selectedShifts, earn, selectedManual],
  );
  const monthNorm = normForMonth(earn, year, month);
  const monthDiff = monthStats.minutes - monthNorm * 60;
  const setMonthNorm = (hours: number) => {
    const next = withMonthNorm(earn, year, month, hours);
    setEarn(next);
    saveEarnings(next);
  };

  const moveMonth = (delta: number) =>
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));

  const goToday = () => {
    const t = new Date();
    setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelected(dateKey(t));
  };

  const selectDay = (d: Date, inMonth: boolean) => {
    setSelected(dateKey(d));
    setEditingShift(null);
    if (!inMonth) setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
  };

  const openEditor = (tripId: string) => setView({ kind: "edit", tripId });

  if (view.kind === "edit") {
    return (
      <TripEditor
        key={view.tripId}
        tripId={view.tripId}
        onBack={() => {
          setTrips(loadTrips());
          setView({ kind: "calendar" });
        }}
        onSwitch={(tripId) => setView({ kind: "edit", tripId })}
      />
    );
  }

  return (
    <section className="stack">
      <div className="card cal-card">
        <div className="cal-head">
          <button type="button" className="btn icon" onClick={() => moveMonth(-1)} aria-label="Предыдущий месяц">
            <BackIcon size={20} />
          </button>
          <h2 className="cal-title">{monthTitle}</h2>
          <button
            type="button"
            className="btn icon flip-x"
            onClick={() => moveMonth(1)}
            aria-label="Следующий месяц"
          >
            <BackIcon size={20} />
          </button>
        </div>

        <div className="cal-grid" role="grid" aria-label={`Календарь, ${monthTitle}`}>
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-dow" aria-hidden="true">
              {w}
            </div>
          ))}
          {cells.map(({ date, key, inMonth }) => {
            const shiftCount = dayCounts.get(key) ?? 0;
            const isToday = key === todayKey;
            const isSelected = key === selected;
            const classes = [
              "cal-day",
              inMonth ? "" : "outside",
              isToday ? "today" : "",
              isSelected ? "selected" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={key}
                type="button"
                className={classes}
                onClick={() => selectDay(date, inMonth)}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}${
                  shiftCount > 0 ? `, смен: ${shiftCount}` : ""
                }`}
              >
                <span>{date.getDate()}</span>
                <span className="cal-dots" aria-hidden="true">
                  {Array.from({ length: Math.min(3, shiftCount) }).map((_, i) => (
                    <span key={i} className="cal-dot" />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cal-tools">
          <button type="button" className="btn secondary cal-today" onClick={goToday}>
            Сегодня
          </button>
          <span className="muted small">Смены из поездок и ручные смены по дате явки.</span>
        </div>

        <div className="cal-summary">
          <div className="cal-sum-item">
            <span className="cal-sum-label">Отработано за месяц</span>
            <strong>{formatDuration(Math.round(monthStats.minutes))}</strong>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Норма часов (можно изменить)</span>
            <NormInput key={monthKey(year, month)} value={monthNorm} onChange={setMonthNorm} />
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Отклонение от нормы</span>
            <strong>
              {monthDiff >= 0 ? "+" : "−"}
              {formatDuration(Math.round(Math.abs(monthDiff)))}
            </strong>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Заработано за месяц</span>
            <strong>{formatMoney(monthStats.total)}</strong>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Аванс (1–14 число)</span>
            <strong>{formatMoney(advanceStats.total)}</strong>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Зарплата (с 15 числа)</span>
            <strong>{formatMoney(salaryStats.total)}</strong>
          </div>
          <div className="cal-sum-item">
            <span className="cal-sum-label">Смен</span>
            <strong>{monthStats.shifts}</strong>
          </div>
        </div>
      </div>

      <div className="card cal-day-card">
        <div className="cal-day-head">
          <h3>Смены</h3>
          <div className="cal-day-head-actions">
            <span className="muted small">{dayItems.length}</span>
            <button
              type="button"
              className="btn secondary cal-add-shift"
              onClick={() => setEditingShift(emptyManualShift(selected))}
            >
              + Смена
            </button>
          </div>
        </div>
        <p className="cal-day-title">{selectedTitle}</p>
        {dayItems.length > 0 && (
          <div className="cal-day-total">
            <span>{formatDuration(Math.round(dayStats.minutes))}</span>
            <span>{formatMoney(dayStats.total)}</span>
          </div>
        )}
        {dayItems.length === 0 ? (
          <p className="muted small cal-empty">На этот день смен нет.</p>
        ) : (
          <ul className="cal-shifts">
            {dayItems.map((item) => {
              if (item.kind === "trip") {
                const trip = item.trip;
                const startTime = splitReportAt(trip.start.reportAt).time;
                const endTime = splitReportAt(trip.surrender.handoverAt).time;
                const legTime = trip.surrender.passenger.departTime && trip.surrender.passenger.arriveTime
                  ? `${trip.surrender.passenger.departTime}-${trip.surrender.passenger.arriveTime}`
                  : "";
                const time = startTime && endTime ? `${startTime}-${endTime}` : startTime || endTime || legTime;
                const sub = shiftSubtitle(trip);
                const route = tripRoute(trip);
                const e = tripEarnings(trip, earn);
                const payOpen = !!openPay[trip.id];
                return (
                  <li key={trip.id} className="shift-item">
                    <div className="shift-row">
                      <button type="button" className="shift-btn" onClick={() => openEditor(trip.id)}>
                        <span className="shift-time" title={startTime && endTime ? `Явка ${startTime}, сдача ${endTime}` : undefined}>
                          {time || "—"}
                        </span>
                        <span className="shift-main">
                          <strong>{shiftTitle(trip)}</strong>
                          {route && <span className="shift-route">{route}</span>}
                          <span className="muted small">{sub || "Бригада не указана"}</span>
                          <span className="shift-pay small">
                            {e
                              ? `${formatDuration(e.minutes)} · ${formatMoney(e.total)}${
                                  e.passengerMinutes > 0 ? " · есть следование пассажиром" : ""
                                }`
                              : "Время работы не заполнено"}
                          </span>
                        </span>
                        <span className="shift-arrow" aria-hidden="true">
                          <ChevronDownIcon size={18} />
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn secondary shift-pay-btn"
                        onClick={() => togglePay(trip.id)}
                        aria-expanded={payOpen}
                        disabled={!e}
                      >
                        Доход
                      </button>
                    </div>
                    {payOpen && e && <ShiftPayDetails e={e} earn={earn} />}
                  </li>
                );
              }
              const shift = item.shift;
              const leg = [shift.passengerTo, shift.passengerBack].find((l) => l.departTime && l.arriveTime);
              const time =
                shift.reportTime && shift.handoverTime
                  ? `${shift.reportTime}-${shift.handoverTime}`
                  : shift.reportTime || shift.handoverTime || (leg ? `${leg.departTime}-${leg.arriveTime}` : "");
              const e = manualShiftEarnings(shift, earn);
              const payOpen = !!openPay[shift.id];
              return (
                <li key={shift.id} className="shift-item manual-shift">
                  <div className="shift-row">
                    <button type="button" className="shift-btn" onClick={() => setEditingShift(shift)}>
                      <span className="shift-time" title={time ? `Явка ${shift.reportTime}, сдача ${shift.handoverTime}` : undefined}>
                        {time || "—"}
                      </span>
                      <span className="shift-main">
                        <strong>{shift.title.trim() || "Смена вручную"}</strong>
                        <span className="muted small">{shift.crew.trim() || "Бригада не указана"}</span>
                        <span className="shift-pay small">
                          {e
                            ? `${formatDuration(e.minutes)} · ${formatMoney(e.total)}${
                                e.passengerMinutes > 0 ? " · есть следование пассажиром" : ""
                              }`
                            : "Время работы не заполнено"}
                        </span>
                      </span>
                      <span className="shift-arrow" aria-hidden="true">
                        <ChevronDownIcon size={18} />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn secondary shift-pay-btn"
                      onClick={() => togglePay(shift.id)}
                      aria-expanded={payOpen}
                      disabled={!e}
                    >
                      Доход
                    </button>
                  </div>
                  {payOpen && e && <ShiftPayDetails e={e} earn={earn} />}
                </li>
              );
            })}
          </ul>
        )}
        {editingShift && (
          <ManualShiftForm
            key={editingShift.id}
            initial={editingShift}
            isNew={!manualShifts.some((s) => s.id === editingShift.id)}
            crews={crews}
            onSave={saveShift}
            onCancel={() => setEditingShift(null)}
            onDelete={() => removeShift(editingShift.id)}
          />
        )}
        {!editingShift && (
          <p className="hint">Ручная смена — краткий режим: явка, сдача, следование пассажиром, название и бригада. Заработок считается по часам.</p>
        )}
      </div>
    </section>
  );
}
