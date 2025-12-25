import { loadData, saveData } from "./storage";

export type Note = {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  updatedAt: string;
};

const KEY = "notes";

export function loadNotes(): Note[] {
  const notes = loadData<Note[]>(KEY, []);
  return Array.isArray(notes) ? notes : [];
}

export function saveNotes(notes: Note[]): boolean {
  return saveData(KEY, notes);
}

export function createNote(title: string, text: string): Note {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: title.trim(),
    text: text.trim(),
    createdAt: now,
    updatedAt: now,
  };
}
