import { useEffect, useState } from "react";
import { createNote, loadNotes, saveNotes, type Note } from "../lib/notes";
import { NoteIcon, PencilIcon, TrashIcon } from "../components/icons";
import KnowledgeBase from "./KnowledgeBase";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotesScreen() {
  const [view, setView] = useState<"notes" | "kb">("notes");
  const [notes, setNotes] = useState<Note[]>(() => loadNotes());
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  const resetForm = () => {
    setTitle("");
    setText("");
    setEditingId(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !text.trim()) return;
    if (editingId) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === editingId
            ? { ...n, title: title.trim() || "Без заголовка", text: text.trim(), updatedAt: new Date().toISOString() }
            : n,
        ),
      );
    } else {
      setNotes((prev) => [createNote(title || "Без заголовка", text), ...prev]);
    }
    resetForm();
  };

  const startEdit = (note: Note) => {
    setView("notes");
    setEditingId(note.id);
    setTitle(note.title);
    setText(note.text);
  };

  const remove = (note: Note) => {
    if (!window.confirm(`Удалить заметку «${note.title}»? Это действие нельзя отменить.`)) return;
    if (editingId === note.id) resetForm();
    setNotes((prev) => prev.filter((n) => n.id !== note.id));
  };

  return (
    <section className="stack">
      <div className="card hero">
        <h2>Заметки</h2>
        <p className="muted">Личные записи и справочник по РЖД. Всё хранится на устройстве и работает без интернета.</p>
      </div>

      <div className="segments" role="tablist" aria-label="Разделы заметок">
        <button
          type="button"
          role="tab"
          aria-selected={view === "notes"}
          className={`segment ${view === "notes" ? "active" : ""}`}
          onClick={() => setView("notes")}
        >
          Мои заметки
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "kb"}
          className={`segment ${view === "kb" ? "active" : ""}`}
          onClick={() => setView("kb")}
        >
          Инфобаза
        </button>
      </div>

      {view === "kb" ? (
        <KnowledgeBase />
      ) : (
        <>
          <form className="card form" onSubmit={submit}>
            <h3>{editingId ? "Редактирование заметки" : "Новая заметка"}</h3>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Заголовок"
              maxLength={120}
              aria-label="Заголовок"
            />
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Текст заметки"
              rows={3}
              aria-label="Текст заметки"
            />
            <div className="row-actions">
              <button className="btn primary" type="submit">
                {editingId ? "Сохранить изменения" : "Сохранить"}
              </button>
              {editingId && (
                <button className="btn secondary" type="button" onClick={resetForm}>
                  Отмена
                </button>
              )}
            </div>
          </form>

          {notes.length === 0 ? (
            <div className="card empty">
              <NoteIcon size={30} />
              <p className="muted">Заметок пока нет. Добавьте первую.</p>
            </div>
          ) : (
            <ul className="list-cards">
              {notes.map((note) => (
                <li key={note.id} className="card item">
                  <div className="item-head">
                    <strong>{note.title}</strong>
                    <div className="item-actions">
                      <button
                        className="btn icon"
                        onClick={() => startEdit(note)}
                        aria-label={`Редактировать «${note.title}»`}
                      >
                        <PencilIcon size={17} />
                      </button>
                      <button className="btn icon" onClick={() => remove(note)} aria-label={`Удалить «${note.title}»`}>
                        <TrashIcon size={18} />
                      </button>
                    </div>
                  </div>
                  {note.text && <p className="item-text">{note.text}</p>}
                  <time className="item-date" dateTime={note.updatedAt || note.createdAt}>
                    {formatDateTime(note.updatedAt || note.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
