import { useRef, useState, type ReactNode } from "react";
import { MARK_COLORS, mergeMarks, type HighlightMark, type MarkColor } from "../lib/trips";

const MARK_BG: Record<MarkColor, string> = {
  yellow: "rgba(255, 224, 71, 0.85)",
  green: "rgba(110, 231, 131, 0.8)",
  blue: "rgba(125, 196, 255, 0.8)",
  pink: "rgba(255, 150, 190, 0.8)",
  orange: "rgba(255, 170, 90, 0.85)",
};

const COLOR_TITLES: Record<MarkColor, string> = {
  yellow: "Жёлтый",
  green: "Зелёный",
  blue: "Голубой",
  pink: "Розовый",
  orange: "Оранжевый",
};

/** Убрать из выделений кусок текста [start, end). */
function subtractRange(list: HighlightMark[], start: number, end: number): HighlightMark[] {
  const out: HighlightMark[] = [];
  for (const m of list) {
    if (m.end <= start || m.start >= end) {
      out.push(m);
      continue;
    }
    if (m.start < start) out.push({ ...m, end: start });
    if (m.end > end) out.push({ ...m, start: end });
  }
  return out;
}

/** Сдвинуть выделения после правки текста: до правки — как было, после — со сдвигом. */
export function adjustMarks(oldValue: string, newValue: string, list: HighlightMark[]): HighlightMark[] {
  if (oldValue === newValue || list.length === 0) return list;
  const minLen = Math.min(oldValue.length, newValue.length);
  let prefix = 0;
  while (prefix < minLen && oldValue[prefix] === newValue[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    oldValue[oldValue.length - 1 - suffix] === newValue[newValue.length - 1 - suffix]
  )
    suffix++;
  const delta = newValue.length - oldValue.length;
  const oldChangeEnd = oldValue.length - suffix;
  const out: HighlightMark[] = [];
  for (const m of list) {
    if (m.end <= prefix) {
      out.push(m);
      continue;
    }
    if (m.start >= oldChangeEnd) {
      out.push({ ...m, start: m.start + delta, end: m.end + delta });
      continue;
    }
    if (m.start < prefix) out.push({ start: m.start, end: prefix, color: m.color });
    if (m.end > oldChangeEnd) {
      const start = Math.max(prefix, oldChangeEnd + delta);
      const end = m.end + delta;
      if (end > start) out.push({ start, end, color: m.color });
    }
  }
  return out.filter((m) => m.end > m.start && m.start >= 0 && m.end <= newValue.length);
}

/** Применить цвет к выделенному куску текста. */
function applyMark(list: HighlightMark[], start: number, end: number, color: MarkColor): HighlightMark[] {
  const out = subtractRange(list, start, end);
  out.push({ start, end, color });
  out.sort((a, b) => a.start - b.start);
  const merged: HighlightMark[] = [];
  for (const m of out) {
    const last = merged[merged.length - 1];
    if (last && m.color === last.color && m.start <= last.end) {
      last.end = Math.max(last.end, m.end);
      continue;
    }
    merged.push({ ...m });
  }
  return merged;
}

function renderMirror(value: string, list: HighlightMark[]): ReactNode[] {
  const out: ReactNode[] = [];
  let pos = 0;
  list.forEach((m, i) => {
    if (m.start > pos) out.push(value.slice(pos, m.start));
    out.push(
      <span key={i} className="hl-mark" style={{ background: MARK_BG[m.color] }}>
        {value.slice(m.start, m.end)}
      </span>,
    );
    pos = m.end;
  });
  if (pos < value.length) out.push(value.slice(pos));
  out.push("\n");
  return out;
}

export function HighlightTextarea({
  value,
  marks,
  baseMarks = [],
  onChange,
  rows = 5,
  placeholder,
  ariaLabel,
}: {
  value: string;
  marks: HighlightMark[];
  /** Автоматические цвета под ручными выделениями. */
  baseMarks?: HighlightMark[];
  onChange: (nextValue: string, nextMarks: HighlightMark[]) => void;
  rows?: number;
  placeholder?: string;
  ariaLabel: string;
}) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const [hint, setHint] = useState("");

  const applyColor = (color: MarkColor) => {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === end) {
      setHint("Сначала выделите текст в поле, потом нажмите цвет.");
      return;
    }
    setHint("");
    onChange(value, applyMark(marks, start, end, color));
  };

  const eraseColor = () => {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === end) {
      setHint("Сначала выделите текст в поле, потом нажмите «Убрать».");
      return;
    }
    setHint("");
    onChange(value, subtractRange(marks, start, end));
  };

  const renderMarks = baseMarks.length > 0 ? mergeMarks(baseMarks, marks) : marks;
  const hasMarks = renderMarks.length > 0;

  return (
    <div className="hl-field">
      <div className="hl-toolbar" role="group" aria-label={`Выделить цветом: ${ariaLabel}`}>
        {MARK_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className="hl-color"
            style={{ background: MARK_BG[color] }}
            title={`Выделить: ${COLOR_TITLES[color].toLowerCase()}`}
            aria-label={`Выделить цветом: ${COLOR_TITLES[color].toLowerCase()}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyColor(color)}
          />
        ))}
        <button
          type="button"
          className="hl-erase"
          onMouseDown={(e) => e.preventDefault()}
          onClick={eraseColor}
        >
          Убрать цвет
        </button>
      </div>
      <div className="hl-editor">
        <div className="hl-mirror" aria-hidden="true" ref={mirrorRef}>
          {renderMirror(value, renderMarks)}
        </div>
        <textarea
          ref={inputRef}
          className="hl-input"
          value={value}
          rows={rows}
          placeholder={placeholder}
          aria-label={ariaLabel}
          spellCheck={false}
          onChange={(e) => {
            const nextValue = e.target.value;
            onChange(nextValue, adjustMarks(value, nextValue, marks));
          }}
          onScroll={(e) => {
            if (mirrorRef.current) mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
        />
      </div>
      {hint !== "" && <p className="hl-hint">{hint}</p>}
      {hint === "" && hasMarks && (
        <p className="hl-hint">Выделить другой цвет: выделите текст и нажмите цвет. «Убрать цвет» снимает выделение.</p>
      )}
    </div>
  );
}
