import type { Check } from "../lib/trips";
import { CheckIcon, CrossIcon, MinusIcon, PlusIcon } from "./icons";

/** Переключатель «галочка / крестик» с третьим состоянием «не отмечено». */
export function CheckToggle({ value, onChange, label }: { value: Check; onChange: (v: Check) => void; label: string }) {
  return (
    <div className="check-pair" role="group" aria-label={label}>
      <button
        type="button"
        className={`check-btn ok ${value === "ok" ? "active" : ""}`}
        aria-pressed={value === "ok"}
        aria-label={`${label}: да`}
        onClick={() => onChange(value === "ok" ? null : "ok")}
      >
        <CheckIcon size={18} />
      </button>
      <button
        type="button"
        className={`check-btn bad ${value === "bad" ? "active" : ""}`}
        aria-pressed={value === "bad"}
        aria-label={`${label}: нет`}
        onClick={() => onChange(value === "bad" ? null : "bad")}
      >
        <CrossIcon size={16} />
      </button>
    </div>
  );
}

/** Счётчик с кнопками «−» и «+» и полем для ввода числа. */
export function Counter({
  value,
  onChange,
  label,
  min = 0,
  max = 9999,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="counter" role="group" aria-label={label}>
      <button
        type="button"
        className="counter-btn"
        onClick={() => onChange(clamp(value - 1))}
        aria-label={`${label}: уменьшить`}
        disabled={value <= min}
      >
        <MinusIcon size={18} />
      </button>
      <input
        className="counter-input"
        inputMode="numeric"
        value={String(value)}
        aria-label={label}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
          onChange(clamp(digits === "" ? min : Number(digits)));
        }}
      />
      <button
        type="button"
        className="counter-btn"
        onClick={() => onChange(clamp(value + 1))}
        aria-label={`${label}: увеличить`}
        disabled={value >= max}
      >
        <PlusIcon size={18} />
      </button>
    </div>
  );
}
