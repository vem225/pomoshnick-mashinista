import { useState, type ReactNode } from "react";
import { BackIcon, ChevronDownIcon, HistoryIcon, TrashIcon } from "../components/icons";
import { crewPersonText } from "../lib/crews";
import {
  AXES_PER_SECTION,
  EXTRA_LABELS,
  GROUP_AXES,
  formatReportAt,
  formatTripDate,
  driverDepotFor,
  loadTrips,
  splitReportAt,
  tripArrivalStation,
  tripDepartureStation,
  meterFields,
  saveTrips,
  type Check,
  type MeterValues,
  type TaState,
  type Trip,
  type TripSand,
} from "../lib/trips";
import { removeTripHistory } from "../lib/tripHistory";
import { findShoulder, routeTrackText } from "../lib/routes";
import { brakingLabel, formatStopMinutes, minStopMinutes } from "../lib/stopNorms";
import { loadDriverProfile } from "../lib/settings";
import { sectionName } from "./SandTab";

function mark(value: Check | "warn"): string {
  return value === "ok" ? "✓" : value === "warn" ? "!" : value === "bad" ? "✗" : "—";
}

const TA_LABELS: Record<TaState, string> = {
  "": "—",
  oplombirovana: "Опломбирована",
  "v-nalichii": "В наличии",
  razoborudovana: "Разоборудована",
};

function ReportRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function sandRows(
  prefix: string,
  sand: TripSand,
  sme: boolean,
  sections: number,
  smeSections: number,
): ReactNode[] {
  const counts = sme ? [sections, smeSections] : [sections];
  const rows: ReactNode[] = [
    <ReportRow
      key={`${prefix}-count`}
      label="Секций"
      value={sme ? `${sections} + ${smeSections} (СМЕ)` : String(sections)}
    />,
  ];
  counts.forEach((count, g) => {
    rows.push(
      <ReportRow
        key={`${prefix}-swap-${g}`}
        label={sme ? `Надписи секций, группа ${g + 1}` : "Надписи секций"}
        value={sand.swaps[g] ? "в обратном порядке" : "обычно"}
      />,
    );
    for (let sec = 0; sec < count; sec++) {
      for (let p = 0; p < AXES_PER_SECTION; p++) {
        const axis = sand.axes[g * GROUP_AXES + sec * AXES_PER_SECTION + p] ?? { upper: null, lower: null };
        const axisNo = p + 1;
        rows.push(
          <ReportRow
            key={`${prefix}-${g}-${sec}-${p}`}
            label={`${sectionName(sec, g === 1)}, ось ${axisNo}`}
            value={`верх. ${mark(axis.upper)} · ниж. ${mark(axis.lower)}`}
          />,
        );
      }
    }
  });
  return rows;
}

function TripReport({ trip }: { trip: Trip }) {
  const s = trip.start;
  const profile = loadDriverProfile();
  const a = trip.acceptance;
  const sme = s.sme;
  const loco = [s.locomotive, s.locomotiveNumber].filter(Boolean).join(" ") || "—";

  const meterRows = (title: string, checked: Check, values: MeterValues): ReactNode[] => {
    const sectors = meterFields(sme)
      .map((f) => ({ label: f.label, value: values[f.id] }))
      .filter((x) => x.value.trim() !== "");
    return [
      <ReportRow key={title} label={title} value={mark(checked)} />,
      ...(checked === "bad"
        ? []
        : sectors.map((x) => <ReportRow key={`${title}-${x.label}`} label={`${title}: ${x.label}`} value={x.value} />)),
    ];
  };

  return (
    <div className="report">
      <div className="report-group">
        <h4>Начало</h4>
        <ReportRow label="Поездка" value={trip.direction === "return" ? "Обратно" : "Туда"} />
        <ReportRow label="Дата и время явки" value={formatReportAt(s.reportAt) || "—"} />
        <ReportRow label="Станция отправления" value={s.departureStation || "—"} />
        <ReportRow label="Станция назначения" value={s.arrivalStation || "—"} />
        <ReportRow label="ТЧМ" value={crewPersonText(s.crew.tchm.name, s.crew.tchm.tab) || "—"} />
        <ReportRow label="ТЧМП" value={crewPersonText(s.crew.tchmp.name, s.crew.tchmp.tab) || "—"} />
        {s.crew.extra.map((person, i) => (
          <ReportRow key={i} label={EXTRA_LABELS[i]} value={crewPersonText(person.name, person.tab) || "—"} />
        ))}
        <ReportRow label="Локомотив" value={loco} />
        <ReportRow label="СМЕ" value={sme ? "Да" : "Нет"} />
        <ReportRow label="Путь" value={s.track || "—"} />
      </div>

      <div className="report-group">
        <h4>Приёмка</h4>
        <ReportRow label="Начало приёмки" value={a.startTime || "—"} />
        <ReportRow label="Конец приёмки" value={a.endTime || "—"} />
        <ReportRow
          label="Проследование КП при выходе"
          value={a.kpOutOnTracks ? "На путях" : a.kpOutTime || "—"}
        />
        <ReportRow label="Прошлые записи в журнале" value={mark(a.journalChecked)} />
        {a.journalNote.trim() !== "" && <ReportRow label="Заметка" value={a.journalNote} />}
        <ReportRow label="Приборы безопасности" value={mark(a.safetyDevices)} />
        <ReportRow label="Тифон" value={mark(a.horn)} />
        <ReportRow label="Свисток" value={mark(a.whistle)} />
        <ReportRow label="Песочные бункера > 50%" value={mark(a.sandBunkers)} />
        <ReportRow label="Тормозные башмаки, шт." value={String(a.brakeShoes)} />
        <ReportRow label="Количество тормозных башмаков соответствует журналу" value={mark(a.brakeShoesMatchJournal)} />
        <ReportRow label="Огнетушители, шт." value={String(a.extinguishers)} />
        <ReportRow label="Количество огнетушителей соответствует журналу" value={mark(a.extinguishersMatchJournal)} />
        <ReportRow label="Печи и сиденья" value={mark(a.stovesSeats)} />
        <ReportRow label="Дублёрские кресла" value={mark(a.spareSeats)} />
        <ReportRow label="ТА" value={TA_LABELS[a.ta]} />
        {meterRows("Основной счётчик", a.meterChecked, a.meter)}
        {meterRows("Рекуперация", a.recuperationChecked, a.recuperation)}
      </div>

      <div className="report-group">
        <h4>Экипажная часть</h4>
        <ReportRow label="Осмотр экипажной части" value={mark(trip.runningGear)} />
      </div>

      <div className="report-group">
        <h4>Пескоподача при приёмке</h4>
        {sandRows("acc", trip.sandAcceptance, sme, s.sections, s.smeSections)}
      </div>

      <div className="report-group">
        <h4>Получение документов</h4>
        <ReportRow label="Путь, на котором стоите" value={trip.documents.track || "—"} />
        <ReportRow
          label="Станция отправления"
          value={trip.documents.station || tripDepartureStation(trip) || "—"}
        />
        <ReportRow
          label="Станция назначения"
          value={trip.documents.arrivalStation || tripArrivalStation(trip) || "—"}
        />
        <ReportRow
          label="Депо приписки машиниста"
          value={trip.documents.tchmDepot || driverDepotFor("tchm", profile) || "—"}
        />
        <ReportRow
          label="Депо приписки помощника"
          value={trip.documents.tchmpDepot || driverDepotFor("tchmp", profile) || "—"}
        />
        <ReportRow
          label="Номер удостоверения"
          value={trip.documents.licenseNumber || profile.licenseNumber || "—"}
        />
        <ReportRow label="Съезжали с тормозных башмаков" value={mark(trip.documents.offShoes)} />
        <ReportRow label="Брали локомотив на воздух" value={mark(trip.documents.onAir)} />
      </div>

      <div className="report-group">
        <h4>Поездная работа</h4>
        <ReportRow
          label="Откуда отправляемся"
          value={trip.work.departure || trip.start.departureStation || trip.work.stretchFrom || "—"}
        />
        <ReportRow label="Номер поезда" value={trip.work.trainNumber || "—"} />
        {trip.work.trainWeight.trim() !== "" && (
          <ReportRow label="Вес поезда, т" value={trip.work.trainWeight} />
        )}
        {trip.work.trainLength.trim() !== "" && (
          <ReportRow label="Длина поезда, усл. ваг." value={trip.work.trainLength} />
        )}
        {trip.work.emptyWagons && <ReportRow label="Есть порожние вагоны" value="Да" />}
        {trip.work.extendedSection && <ReportRow label="Удлинённый участок обслуживания" value="Да" />}
        <ReportRow
          label="Перегон"
          value={
            trip.work.stretchFrom || trip.work.stretchTo
              ? `${trip.work.stretchFrom || "—"} — ${trip.work.stretchTo || "—"}`
              : "—"
          }
        />
        {(() => {
          const shoulder = findShoulder(trip.work.stretchFrom, trip.work.stretchTo);
          const variant = shoulder?.variants.find((v) => v.id === trip.work.routeVia);
          return variant ? <ReportRow label="Путь" value={variant.title} /> : null;
        })()}
        {(() => {
          const track =
            trip.work.routeTrack.trim() ||
            routeTrackText(trip.work.stretchFrom, trip.work.stretchTo, trip.work.routeVia);
          return track ? <ReportRow label="Путь следования" value={track} /> : null;
        })()}
        {trip.work.stops.map((stop, i) =>
          i === 0 ? (
            <ReportRow
              key={stop.id || i}
              label={`Остановка 1 (отправление): ${tripDepartureStation(trip) || stop.name || "—"}`}
              value={`отпр. ${stop.departure || "—"}`}
            />
          ) : (
            <ReportRow
              key={stop.id || i}
              label={`Остановка ${i + 1}: ${stop.name || "—"}`}
              value={`приб. ${stop.arrival || "—"}, отпр. ${stop.departure || "—"}, простой ${stop.dwell} мин${
                stop.finalArrival ? ", окончательное прибытие" : ""
              }${(() => {
                if (!stop.braking) return "";
                const norm = minStopMinutes({
                  braking: stop.braking,
                  kind: trip.work.trainKind,
                  profile: trip.work.trackProfile,
                  trainLength: trip.work.trainLength,
                  cold: trip.work.coldWeather,
                });
                return `, ${brakingLabel(stop.braking).toLowerCase()}${
                  norm ? `, минимум ${formatStopMinutes(norm.minutes)}` : ""
                }`;
              })()}`}
            />
          ),
        )}
        {trip.work.limitNotes.trim() !== "" && (
          <ReportRow label="Ограничения скорости и пробы тормозов" value={trip.work.limitNotes} />
        )}
        {trip.work.remarks.trim() !== "" && (
          <ReportRow label="Замечания и приказы по поездке" value={trip.work.remarks} />
        )}
      </div>

      <div className="report-group">
        <h4>Пескоподача при сдаче</h4>
        {sandRows("surrender", trip.sandSurrender, sme, s.sections, s.smeSections)}
      </div>

      <div className="report-group">
        <h4>Сдача</h4>
        <ReportRow label="Дата и время сдачи" value={formatReportAt(trip.surrender.handoverAt) || "—"} />
        <ReportRow label="Начало сдачи" value={trip.surrender.startTime || "—"} />
        <ReportRow label="Конец сдачи" value={trip.surrender.endTime || "—"} />
        <ReportRow
          label="Проследование КП при заходе"
          value={trip.surrender.kpInOnTracks ? "На путях" : trip.surrender.kpInTime || "—"}
        />
        {meterRows("Основной счётчик", trip.surrender.meterChecked, trip.surrender.meter)}
        {meterRows("Рекуперация", trip.surrender.recuperationChecked, trip.surrender.recuperation)}
        <ReportRow label="Ручные тормоза затянуты" value={mark(trip.surrender.handBrakes)} />
        <ReportRow label="Количество ручных тормозов, шт." value={String(trip.surrender.handBrakesCount)} />
        <ReportRow label="Состав закреплён" value={mark(trip.surrender.trainSecured)} />
        <ReportRow label="Тормозных башмаков, шт." value={String(trip.surrender.shoesCount)} />
        <ReportRow label="Номера башмаков" value={trip.surrender.shoeNumbers || "—"} />
        {(trip.surrender.passenger.trainNumber.trim() !== "" ||
          trip.surrender.passenger.departStation.trim() !== "" ||
          trip.surrender.passenger.arriveStation.trim() !== "" ||
          trip.surrender.passenger.departTime !== "" ||
          trip.surrender.passenger.arriveTime !== "") && (
          <ReportRow
            label="Следование пассажиром"
            value={[
              trip.surrender.passenger.trainNumber.trim() !== "" && `поезд № ${trip.surrender.passenger.trainNumber.trim()}`,
              trip.surrender.passenger.departStation.trim() !== "" && `отправление ${trip.surrender.passenger.departStation.trim()}${
                trip.surrender.passenger.departTime ? `, ${trip.surrender.passenger.departTime}` : ""
              }`,
              trip.surrender.passenger.arriveStation.trim() !== "" && `прибытие ${trip.surrender.passenger.arriveStation.trim()}${
                trip.surrender.passenger.arriveTime ? `, ${trip.surrender.passenger.arriveTime}` : ""
              }`,
            ]
              .filter(Boolean)
              .join("; ")}
          />
        )}
      </div>
    </div>
  );
}

export default function TripHistory({ onBack, onEdit }: { onBack: () => void; onEdit: (id: string) => void }) {
  const [trips, setTrips] = useState<Trip[]>(() => loadTrips());
  const [openId, setOpenId] = useState<string | null>(null);
  // Новые поездки сверху, поездки без даты — в конце.
  const sortedTrips = [...trips].sort((a, b) => {
    const ka = a.start.reportAt || "";
    const kb = b.start.reportAt || "";
    if (!ka && !kb) return 0;
    if (!ka) return 1;
    if (!kb) return -1;
    return kb.localeCompare(ka);
  });

  const remove = (id: string) => {
    if (!window.confirm("Удалить поездку? Это действие нельзя отменить.")) return;
    const next = trips.filter((t) => t.id !== id);
    setTrips(next);
    saveTrips(next);
    removeTripHistory(id);
    if (openId === id) setOpenId(null);
  };

  return (
    <section className="stack">
      <button type="button" className="btn secondary btn-back" onClick={onBack}>
        <BackIcon size={18} />
        <span>Назад</span>
      </button>

      <div className="card hero">
        <h2>История поездок</h2>
        <p className="muted">Все сохранённые поездки. Нажмите на поездку, чтобы раскрыть полный отчёт или отредактировать её.</p>
      </div>

      {sortedTrips.length === 0 ? (
        <div className="card empty">
          <HistoryIcon size={30} />
          <p className="muted">Поездок пока нет.</p>
        </div>
      ) : (
        <ul className="list-cards">
          {sortedTrips.map((trip) => {
            const open = openId === trip.id;
            const loco = [trip.start.locomotive, trip.start.locomotiveNumber].filter(Boolean).join(" ");
            const dirLabel = trip.direction === "return" ? "Поездка обратно" : "Поездка туда";
            const reportDate = splitReportAt(trip.start.reportAt).date;
            const reportTime = splitReportAt(trip.start.reportAt).time;
            return (
              <li key={trip.id} className="card item">
                <button
                  type="button"
                  className="history-head"
                  onClick={() => setOpenId(open ? null : trip.id)}
                  aria-expanded={open}
                >
                  <span className="history-head-text">
                    <strong>{formatTripDate(reportDate) || "Без даты"}</strong>
                    <span className="muted small">{[dirLabel, loco || "Локомотив не указан"].join(" · ")}</span>
                  </span>
                  <span className={`history-chevron ${open ? "open" : ""}`}>
                    <ChevronDownIcon size={20} />
                  </span>
                </button>

                <dl className="summary-grid">
                  <div>
                    <dt>Явка</dt>
                    <dd>{reportTime || "—"}</dd>
                  </div>
                  <div>
                    <dt>Секции</dt>
                    <dd>
                      {trip.start.sme
                        ? `${trip.start.sections} + ${trip.start.smeSections} (СМЕ)`
                        : String(trip.start.sections)}
                    </dd>
                  </div>
                  <div>
                    <dt>Сдача</dt>
                    <dd>{trip.surrender.handoverAt ? formatReportAt(trip.surrender.handoverAt) : "—"}</dd>
                  </div>
                  <div>
                    <dt>Остановок</dt>
                    <dd>{trip.work.stops.length}</dd>
                  </div>
                </dl>

                {open && (
                  <>
                    <TripReport trip={trip} />
                    <div className="row-actions">
                      <button type="button" className="btn primary" onClick={() => onEdit(trip.id)}>
                        Редактировать
                      </button>
                      <button type="button" className="btn danger" onClick={() => remove(trip.id)}>
                        <TrashIcon size={16} />
                        <span>Удалить</span>
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
