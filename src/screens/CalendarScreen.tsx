import { useEffect, useMemo, useState } from "react";
import { BackIcon, ChevronDownIcon } from "../components/icons";
import { crewPersonText } from "../lib/crews";
import { formatDuration, loadTrips, splitReportAt, tripRoute, type Trip } from "../lib/trips";
import {
  formatMoney,
  loadEarnings,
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

function dayTrips(trips: Trip[], key: string): Trip[] {
  return trips
    .filter((t) => splitReportAt(t.start.reportAt).date === key)
    .sort((a, b) => splitReportAt(a.start.reportAt).time.localeCompare(splitReportAt(b.start.reportAt).time));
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
          Первые 12 ч работы считаются как поездная работа, остальное время — следование пассажиром. Время из раздела «Сдача» добавляется к пассажирским часам.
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

  useEffect(() => {
    onEditingChange?.(view.kind === "edit");
  }, [view, onEditingChange]);

  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);

  const now = new Date();
  const todayKey = dateKey(now);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const byDay = useMemo(() => {
    const map = new Map<string, Trip[]>();
    for (const trip of trips) {
      const date = splitReportAt(trip.start.reportAt).date;
      if (!date) continue;
      const list = map.get(date);
      if (list) list.push(trip);
      else map.set(date, [trip]);
    }
    return map;
  }, [trips]);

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
  const monthTitle = capitalize(cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }));
  const monthStats = useMemo(() => {
    const range = monthRange(year, month);
    return periodStats(trips, earn, range.from, range.to);
  }, [trips, earn, year, month]);
  const dayStats = useMemo(() => periodStats(selectedShifts, earn), [selectedShifts, earn]);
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
            const shifts = byDay.get(key) ?? [];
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
                  shifts.length > 0 ? `, смен: ${shifts.length}` : ""
                }`}
              >
                <span>{date.getDate()}</span>
                <span className="cal-dots" aria-hidden="true">
                  {shifts.slice(0, 3).map((t, i) => (
                    <span key={t.id || i} className="cal-dot" />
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
          <span className="muted small">Смены переносятся из поездок по дате явки.</span>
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
            <span className="cal-sum-label">Смен</span>
            <strong>{monthStats.shifts}</strong>
          </div>
        </div>
      </div>

      <div className="card cal-day-card">
        <div className="cal-day-head">
          <h3>Смены</h3>
          <span className="muted small">{selectedShifts.length}</span>
        </div>
        <p className="cal-day-title">{selectedTitle}</p>
        {selectedShifts.length > 0 && (
          <div className="cal-day-total">
            <span>{formatDuration(Math.round(dayStats.minutes))}</span>
            <span>{formatMoney(dayStats.total)}</span>
          </div>
        )}
        {selectedShifts.length === 0 ? (
          <p className="muted small cal-empty">На этот день смен нет.</p>
        ) : (
          <ul className="cal-shifts">
            {selectedShifts.map((trip) => {
              const startTime = splitReportAt(trip.start.reportAt).time;
              const endTime = splitReportAt(trip.surrender.handoverAt).time;
              const time = startTime && endTime ? `${startTime}-${endTime}` : startTime;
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
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
