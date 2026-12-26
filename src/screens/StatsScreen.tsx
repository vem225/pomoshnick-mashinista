import { useMemo, useState } from "react";
import { formatDuration, loadTrips } from "../lib/trips";
import {
  formatMoney,
  loadEarnings,
  monthRange,
  normForMonth,
  periodStats,
  type EarningsSettings,
} from "../lib/earnings";
import { loadManualShifts } from "../lib/manualShifts";

export default function StatsScreen() {
  const trips = useMemo(() => loadTrips(), []);
  const manualShifts = useMemo(() => loadManualShifts(), []);
  const earn = useMemo<EarningsSettings>(() => loadEarnings(), []);
  const now = useMemo(() => new Date(), []);
  const thisMonth = monthRange(now.getFullYear(), now.getMonth());
  const [from, setFrom] = useState(thisMonth.from);
  const [to, setTo] = useState(thisMonth.to);
  const stats = useMemo(() => periodStats(trips, earn, from, to, manualShifts), [trips, earn, from, to, manualShifts]);
  const sameMonth = /^\d{4}-\d{2}/.test(from) && from.slice(0, 7) === to.slice(0, 7) && from <= to;
  const periodNorm = sameMonth ? normForMonth(earn, Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1) : earn.monthlyNorm;
  const normDiff = stats.minutes - periodNorm * 60;
  const avgMinutes = stats.shifts > 0 ? stats.minutes / stats.shifts : 0;
  const avgTotal = stats.shifts > 0 ? stats.total / stats.shifts : 0;

  return (
    <section className="stack">
      <div className="card">
        <h3>Статистика по заработку и сменам</h3>
        <div className="row-actions earn-presets">
          <button
            type="button"
            className="btn secondary"
            onClick={() => {
              const m = monthRange(now.getFullYear(), now.getMonth());
              setFrom(m.from);
              setTo(m.to);
            }}
          >
            Этот месяц
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={() => {
              const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
              const m = monthRange(d.getFullYear(), d.getMonth());
              setFrom(m.from);
              setTo(m.to);
            }}
          >
            Прошлый месяц
          </button>
        </div>
        <div className="grid-2">
          <label className="field">
            <span className="field-label">С</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="Начало периода"
            />
          </label>
          <label className="field">
            <span className="field-label">По</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Конец периода" />
          </label>
        </div>
        {stats.shifts === 0 && <p className="hint">За выбранный период смен нет.</p>}
        <div className="earn-rows">
          <div className="row">
            <span className="muted">Всего смен</span>
            <span>
              <strong>{stats.shifts}</strong>
            </span>
          </div>
          <div className="row">
            <span className="muted">Поездок</span>
            <span>{stats.trips}</span>
          </div>
          <div className="row">
            <span className="muted">Ручных смен</span>
            <span>{stats.manualShifts}</span>
          </div>
          <div className="row">
            <span className="muted">Всего часов</span>
            <span>
              <strong>{formatDuration(Math.round(stats.minutes))}</strong>
            </span>
          </div>
          <div className="row">
            <span className="muted">Поездные часы</span>
            <span>{formatDuration(Math.round(stats.trainMinutes))}</span>
          </div>
          <div className="row">
            <span className="muted">Следование пассажиром</span>
            <span>{formatDuration(Math.round(stats.passengerMinutes))}</span>
          </div>
          <div className="row">
            <span className="muted">Ночные часы</span>
            <span>{formatDuration(Math.round(stats.nightMinutes))}</span>
          </div>
          <div className="row">
            <span className="muted">Средняя смена</span>
            <span>{stats.shifts > 0 ? formatDuration(Math.round(avgMinutes)) : "—"}</span>
          </div>
          {sameMonth && (
            <>
              <div className="row">
                <span className="muted">Норма часов за месяц</span>
                <span>{periodNorm} ч</span>
              </div>
              <div className="row">
                <span className="muted">Отклонение от нормы</span>
                <span>
                  {normDiff >= 0 ? "+" : "−"}
                  {formatDuration(Math.round(Math.abs(normDiff)))}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card">
        <h3>Заработок за период</h3>
        <div className="earn-rows">
          <div className="row">
            <span className="muted">По ставке</span>
            <span>{formatMoney(stats.base)}</span>
          </div>
          {stats.night > 0 && (
            <div className="row">
              <span className="muted">Ночные</span>
              <span>{formatMoney(stats.night)}</span>
            </div>
          )}
          {stats.singleLocoPay > 0 && (
            <div className="row">
              <span className="muted">Одиночный локомотив</span>
              <span>{formatMoney(stats.singleLocoPay)}</span>
            </div>
          )}
          {stats.hazard > 0 && (
            <div className="row">
              <span className="muted">Вредность</span>
              <span>{formatMoney(stats.hazard)}</span>
            </div>
          )}
          {stats.extendedPay > 0 && (
            <div className="row">
              <span className="muted">Удлинённый участок</span>
              <span>{formatMoney(stats.extendedPay)}</span>
            </div>
          )}
          {stats.heavyPay > 0 && (
            <div className="row">
              <span className="muted">Тяжеловесный / длинносоставный</span>
              <span>{formatMoney(stats.heavyPay)}</span>
            </div>
          )}
          <div className="row">
            <span className="muted">В среднем за смену</span>
            <span>{stats.shifts > 0 ? formatMoney(avgTotal) : "—"}</span>
          </div>
          <div className="row">
            <span className="muted">Итого за период</span>
            <span>
              <strong>{formatMoney(stats.total)}</strong>
            </span>
          </div>
        </div>
        <p className="hint">
          Ночная смена делится по календарным дням. Ставка и надбавки — в «Настройках» → «Заработок».
        </p>
      </div>
    </section>
  );
}
