import { useEffect, useMemo, useState } from "react";
import { HistoryIcon, TrainIcon } from "../components/icons";
import { newId } from "../lib/storage";
import { formatReportAt, loadTrips, tripRoute, type Trip } from "../lib/trips";
import TripEditor from "./TripEditor";
import TripHistory from "./TripHistory";

type View = { kind: "home" } | { kind: "edit"; tripId: string } | { kind: "history" };

/** Последние поездки: сначала с самой поздней датой явки. */
function recentTrips(trips: Trip[]): Trip[] {
  return [...trips]
    .sort((a, b) => {
      const da = a.start.reportAt || a.updatedAt;
      const db = b.start.reportAt || b.updatedAt;
      return db.localeCompare(da);
    })
    .slice(0, 3);
}

export default function TripsScreen({ onEditingChange }: { onEditingChange?: (editing: boolean) => void }) {
  const [view, setView] = useState<View>({ kind: "home" });
  const [editorReturn, setEditorReturn] = useState<View>({ kind: "home" });
  const [trips, setTrips] = useState<Trip[]>(() => loadTrips());

  useEffect(() => {
    if (view.kind === "home") setTrips(loadTrips());
  }, [view]);

  const recent = useMemo(() => recentTrips(trips), [trips]);

  useEffect(() => {
    onEditingChange?.(view.kind === "edit");
  }, [view, onEditingChange]);

  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);

  const openEditor = (tripId: string, from: View) => {
    setEditorReturn(from);
    setView({ kind: "edit", tripId });
  };

  if (view.kind === "edit") {
    return (
      <TripEditor
        key={view.tripId}
        tripId={view.tripId}
        onBack={() => setView(editorReturn)}
        onSwitch={(tripId) => setView({ kind: "edit", tripId })}
      />
    );
  }

  if (view.kind === "history") {
    return (
      <TripHistory
        onBack={() => setView({ kind: "home" })}
        onEdit={(tripId) => openEditor(tripId, { kind: "history" })}
      />
    );
  }

  return (
    <section className="stack">
      <div className="card hero">
        <h2>Поездки</h2>
        <p className="muted">Создайте новую поездку или откройте историю. Всё сохраняется на устройстве автоматически.</p>
      </div>

      <div className="trips-actions">
        <button
          type="button"
          className="btn primary trip-new"
          onClick={() => openEditor(newId(), { kind: "home" })}
        >
          <TrainIcon size={24} />
          <span>Новая поездка</span>
        </button>
        <button type="button" className="btn secondary trip-history" onClick={() => setView({ kind: "history" })}>
          <HistoryIcon size={22} />
          <span>История поездок</span>
        </button>
      </div>

      {recent.length > 0 && (
        <div className="card">
          <h3>Последние поездки</h3>
          <ul className="list-cards">
            {recent.map((trip) => {
              const date = formatReportAt(trip.start.reportAt) || "Без даты";
              const loco = [trip.start.locomotive, trip.start.locomotiveNumber].filter(Boolean).join(" ");
              const route = tripRoute(trip);
              const dir = trip.direction === "return" ? "Обратно" : "Туда";
              return (
                <li key={trip.id}>
                  <button
                    type="button"
                    className="btn secondary trip-recent"
                    onClick={() => openEditor(trip.id, { kind: "home" })}
                  >
                    <strong>{date}</strong>
                    <span className="muted small">{[dir, route, loco].filter(Boolean).join(" · ") || "Поездка"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
