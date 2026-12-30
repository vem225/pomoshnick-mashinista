import { AXES_PER_SECTION, GROUP_AXES, LETTERS, type SandPipe, type TripSand } from "../lib/trips";

const SAND_W = 336;
const SEC_W = 150;
const SEC_H = 104;
const SEC_Y = 24;
const ROW_H = 164;
const UNIT_GAP = 12;
const UNIT_X = (SAND_W - (SEC_W * 2 + UNIT_GAP)) / 2;
const AXLE_OFFSETS = [27, 61, 95, 129];
const WHEEL_Y = { upper: 38, lower: 114 } as const;
const PIPE_Y = { upper: 60, lower: 92 } as const;
const AXLE_LABEL_Y = SEC_Y + SEC_H + 18;
const SEC_CY = SEC_Y + SEC_H / 2;

function nextCheck(v: SandPipe): SandPipe {
  return v === null ? "ok" : v === "ok" ? "warn" : v === "warn" ? "bad" : null;
}

function pipeGlyph(v: SandPipe): string {
  return v === "ok" ? "✓" : v === "warn" ? "!" : v === "bad" ? "✗" : "";
}

/** Секция по порядку в группе: А(1), Б(2), В(3), Г(4). Для СМЕ — с пометкой. */
export function sectionName(pos: number, smeGroup: boolean): string {
  const name = `Секция ${LETTERS[pos] ?? pos + 1}(${pos + 1})`;
  return smeGroup ? `${name} (СМЕ)` : name;
}

/** Схема пескоподачи: по 4 колёсные пары на секцию, число секций задаётся в «Начале». */
export function SandTab({
  title,
  sme,
  sections,
  smeSections,
  sand,
  onChange,
}: {
  title: string;
  sme: boolean;
  sections: number;
  smeSections: number;
  sand: TripSand;
  onChange: (next: TripSand, key: string) => void;
}) {
  const axes = sand.axes;
  // Группа 1 — обычные секции, группа 2 — секции СМЕ.
  const counts = sme ? [sections, smeSections] : [sections];
  const offsets: number[] = [];
  let totalRows = 0;
  for (const n of counts) {
    offsets.push(totalRows);
    totalRows += Math.ceil(n / 2);
  }
  const totalHeight = totalRows * ROW_H;
  const totalAxles = counts.reduce((a, b) => a + b, 0) * AXES_PER_SECTION;

  const isSwapped = (g: number) => sand.swaps[g] === true;

  const togglePipe = (axisIndex: number, pipe: "upper" | "lower") =>
    onChange(
      {
        ...sand,
        axes: sand.axes.map((a, i) => (i === axisIndex ? { ...a, [pipe]: nextCheck(a[pipe]) } : a)),
      },
      `pipe.${axisIndex}.${pipe}.${axes[axisIndex]?.[pipe] ?? "none"}`,
    );

  const toggleSwap = (g: number) => {
    const next = [0, 1].map((i) => (i === g ? !isSwapped(i) : isSwapped(i)));
    onChange({ ...sand, swaps: next }, `swap.${g}.${isSwapped(g)}`);
  };

  return (
    <div className="stack">
      <div className="card sand-card">
        <h3>{title}</h3>
        <p className="hint">
          Нажмите на трубу у колеса: ✓ — исправна, жёлтый ! — предупреждение, ✗ — неисправна. Повторное нажатие меняет отметку.
        </p>

        <svg
          className="sand-svg"
          viewBox={`0 0 ${SAND_W} ${totalHeight}`}
          role="img"
          aria-label={`${title}: схема пескоподачи локомотива`}
        >
          {counts.map((count, g) => {
            const rows = Math.ceil(count / 2);
            const swapped = isSwapped(g);
            return Array.from({ length: rows }, (_, r) => {
              const rowY = (offsets[g] + r) * ROW_H;
              const slots = Math.min(2, count - r * 2);
              return (
                <g key={`${g}-${r}`}>
                  {Array.from({ length: slots }, (_, s) => {
                    const pos = r * 2 + s;
                    // В группе надписи секций можно перевернуть: А(1) ↔ Б(2) и т. д.
                    const logicalPos = swapped ? count - 1 - pos : pos;
                    // Одна секция в ряду — ставим по центру.
                    const secX =
                      slots === 1 ? UNIT_X + (SEC_W + UNIT_GAP) / 2 : UNIT_X + s * (SEC_W + UNIT_GAP);
                    const cx = secX + SEC_W / 2;
                    const axisBase = g * GROUP_AXES + logicalPos * AXES_PER_SECTION;

                    return (
                      <g key={s}>
                        <rect className="sand-body" x={secX} y={rowY + SEC_Y} width={SEC_W} height={SEC_H} rx={16} />
                        <text className="sand-label" x={cx} y={rowY + 15} textAnchor="middle">
                          {sectionName(logicalPos, g === 1)}
                        </text>

                        {[0, 1, 2, 3].map((pos2) => {
                          const axisId = axisBase + pos2;
                          // Номера колёсных пар: всегда 1–4 на каждой секции.
                          const axisNo = pos2 + 1;
                          const x = secX + AXLE_OFFSETS[pos2];
                          const axis = axes[axisId] ?? { upper: null, lower: null };

                          return (
                            <g key={pos2}>
                              <line
                                className="sand-axle"
                                x1={x}
                                y1={rowY + WHEEL_Y.upper}
                                x2={x}
                                y2={rowY + WHEEL_Y.lower}
                              />
                              <circle className="sand-wheel" cx={x} cy={rowY + WHEEL_Y.upper} r={8} />
                              <circle className="sand-wheel" cx={x} cy={rowY + WHEEL_Y.lower} r={8} />

                              {(["upper", "lower"] as const).map((pipe) => {
                                const value = axis[pipe];
                                return (
                                  <g
                                    key={pipe}
                                    className={`sand-pipe ${value ?? ""}`}
                                    onClick={() => togglePipe(axisId, pipe)}
                                  >
                                    <circle cx={x} cy={rowY + PIPE_Y[pipe]} r={12} />
                                    <text x={x} y={rowY + PIPE_Y[pipe]}>
                                      {pipeGlyph(value)}
                                    </text>
                                  </g>
                                );
                              })}

                              <text className="sand-label" x={x} y={rowY + AXLE_LABEL_Y} textAnchor="middle">
                                {axisNo}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}

                  {slots === 2 && (
                    <line
                      className="sand-coupler"
                      x1={UNIT_X + SEC_W}
                      y1={rowY + SEC_CY}
                      x2={UNIT_X + SEC_W + UNIT_GAP}
                      y2={rowY + SEC_CY}
                    />
                  )}
                </g>
              );
            });
          })}
        </svg>

        <div className="row-actions">
          {counts.map((_, g) => (
            <button key={g} type="button" className="btn secondary" onClick={() => toggleSwap(g)}>
              {isSwapped(g) ? "Обычный порядок секций" : "Обратный порядок секций"} {g + 1}
            </button>
          ))}
        </div>

        <p className="hint">
          {sme
            ? `СМЕ: секций ${counts[0]} + ${counts[1]}, колёсных пар: ${totalAxles}.`
            : `Секций: ${counts[0]}, колёсных пар: ${totalAxles}. При СМЕ будет две группы секций.`}
        </p>
      </div>
    </div>
  );
}
