import { loadData, newId, saveData } from "./storage";

export type Note = {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  updatedAt: string;
};

const KEY = "notes";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function loadNotes(): Note[] {
  const raw = loadData<unknown>(KEY, []);
  if (!Array.isArray(raw)) return [];
  const now = new Date().toISOString();
  return raw
    .filter((n): n is Record<string, unknown> => Boolean(n) && typeof n === "object")
    .map((n) => ({
      id: text(n.id) || newId(),
      title: text(n.title) || "Без заголовка",
      text: text(n.text),
      createdAt: text(n.createdAt) || now,
      updatedAt: text(n.updatedAt) || text(n.createdAt) || now,
    }));
}

export function saveNotes(notes: Note[]): boolean {
  return saveData(KEY, notes);
}

export function createNote(title: string, text: string): Note {
  const now = new Date().toISOString();
  return {
    id: newId(),
    title: title.trim(),
    text: text.trim(),
    createdAt: now,
    updatedAt: now,
  };
}
