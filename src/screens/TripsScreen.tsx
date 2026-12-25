import { useEffect, useState } from "react";
import { HistoryIcon, TrainIcon } from "../components/icons";
import { newId } from "../lib/storage";
import TripEditor from "./TripEditor";
import TripHistory from "./TripHistory";

type View = { kind: "home" } | { kind: "edit"; tripId: string } | { kind: "history" };

export default function TripsScreen({ onEditingChange }: { onEditingChange?: (editing: boolean) => void }) {
  const [view, setView] = useState<View>({ kind: "home" });
  const [editorReturn, setEditorReturn] = useState<View>({ kind: "home" });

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
    </section>
  );
}
