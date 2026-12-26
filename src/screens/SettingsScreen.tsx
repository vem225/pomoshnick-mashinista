import { useMemo, useState } from "react";
import {
  ACCENTS,
  FONT_FAMILIES,
  FONT_SIZES,
  loadDriverProfile,
  saveDriverProfile,
  type Appearance,
  type DriverProfile,
} from "../lib/settings";
import { EarningsFields, ProfileFields } from "../components/SettingsFields";
import { usedBytes } from "../lib/storage";
import { formatDuration, loadTrips } from "../lib/trips";
import {
  formatMoney,
  loadEarnings,
  monthRange,
  normForMonth,
  periodStats,
  saveEarnings,
  type EarningsSettings,
} from "../lib/earnings";
import { loadNotes } from "../lib/notes";
import { loadManualShifts } from "../lib/manualShifts";
import CloudBackupCard from "../components/CloudBackupCard";
import { APP_VERSION, checkForUpdate, loadUpdatePrefs, openExternal, saveUpdatePrefs } from "../lib/updates";
import { crewPersonText, createCrew, loadCrews, saveCrews, type Crew } from "../lib/crews";
import { CheckIcon, TrashIcon } from "../components/icons";

type Props = {
  appearance: Appearance;
  onChange: (next: Appearance) => void;
};

export default function SettingsScreen({ appearance, onChange }: Props) {
  const kb = (usedBytes() / 1024).toFixed(1);
  const trips = useMemo(() => loadTrips(), []);
  const manualShifts = useMemo(() => loadManualShifts(), []);
  const tripsCount = trips.length;
  const notesCount = useMemo(() => loadNotes().length, []);

  const [earn, setEarn] = useState<EarningsSettings>(() => loadEarnings());
  const updateEarn = (patch: Partial<EarningsSettings>) => {
    const next = { ...earn, ...patch };
    setEarn(next);
    saveEarnings(next);
  };
  const now = new Date();
  const thisMonth = monthRange(now.getFullYear(), now.getMonth());
  const [from, setFrom] = useState(thisMonth.from);
  const [to, setTo] = useState(thisMonth.to);
  const stats = useMemo(() => periodStats(trips, earn, from, to, manualShifts), [trips, earn, from, to, manualShifts]);
  const sameMonth = /^\d{4}-\d{2}/.test(from) && from.slice(0, 7) === to.slice(0, 7) && from <= to;
  const periodNorm = sameMonth ? normForMonth(earn, Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1) : earn.monthlyNorm;
  const normDiff = stats.minutes - periodNorm * 60;

  const [profile, setProfile] = useState<DriverProfile>(() => loadDriverProfile());
  const updateProfile = (patch: Partial<DriverProfile>) => {
    const next = { ...profile, ...patch };
    setProfile(next);
    saveDriverProfile(next);
  };

  const [crews, setCrews] = useState<Crew[]>(() => loadCrews());
  const [trackUpdates, setTrackUpdates] = useState(() => loadUpdatePrefs().tracking);
  const [checking, setChecking] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<{ kind: "ok" | "info" | "err"; text: string; url?: string } | null>(null);

  const onCheckUpdates = async () => {
    if (checking) return;
    setChecking(true);
    setUpdateMsg(null);
    const r = await checkForUpdate();
    setChecking(false);
    if (r.status === "update") {
      setUpdateMsg({
        kind: "ok",
        text: `Вышла версия ${r.info.version}${r.info.prerelease ? " (бета)" : ""}. У вас ${APP_VERSION}.`,
        url: r.info.url,
      });
    } else if (r.status === "latest") {
      setUpdateMsg({ kind: "info", text: `У вас последняя версия (${APP_VERSION}).` });
    } else if (r.status === "none") {
      setUpdateMsg({ kind: "info", text: "На GitHub пока нет ни одного релиза." });
    } else {
      setUpdateMsg({ kind: "err", text: r.message });
    }
  };
  const [crewName, setCrewName] = useState("");
  const [crewTchmName, setCrewTchmName] = useState("");
  const [crewTchmTab, setCrewTchmTab] = useState("");
  const [crewTchmpName, setCrewTchmpName] = useState("");
  const [crewTchmpTab, setCrewTchmpTab] = useState("");

  const updateCrews = (next: Crew[]) => {
    setCrews(next);
    saveCrews(next);
  };

  const addCrew = (e: React.FormEvent) => {
    e.preventDefault();
    const name = crewName.trim();
    const emptyPerson =
      (n: string, t: string) => n.trim() === "" && t.trim() === "";
    if (!name || (emptyPerson(crewTchmName, crewTchmTab) && emptyPerson(crewTchmpName, crewTchmpTab))) return;
    updateCrews([createCrew(name, crewTchmName, crewTchmTab, crewTchmpName, crewTchmpTab), ...crews]);
    setCrewName("");
    setCrewTchmName("");
    setCrewTchmTab("");
    setCrewTchmpName("");
    setCrewTchmpTab("");
  };

  const removeCrew = (id: string) => {
    const crew = crews.find((c) => c.id === id);
    if (!window.confirm(`Удалить бригаду «${crew?.name ?? ""}»?`)) return;
    updateCrews(crews.filter((c) => c.id !== id));
  };

  return (
    <section className="stack">
      <div className="card form">
        <h3>Оформление</h3>

        <div className="setting">
          <span className="setting-label">Тема</span>
          <div className="segments" role="group" aria-label="Тема">
            <button
              type="button"
              className={`segment ${appearance.theme === "dark" ? "active" : ""}`}
              aria-pressed={appearance.theme === "dark"}
              onClick={() => onChange({ ...appearance, theme: "dark" })}
            >
              Тёмная
            </button>
            <button
              type="button"
              className={`segment ${appearance.theme === "light" ? "active" : ""}`}
              aria-pressed={appearance.theme === "light"}
              onClick={() => onChange({ ...appearance, theme: "light" })}
            >
              Светлая
            </button>
          </div>
        </div>

        <div className="setting">
          <span className="setting-label">Акцентный цвет</span>
          <div className="swatches" role="group" aria-label="Акцентный цвет">
            {ACCENTS.map((a) => {
              const active = appearance.accent === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  className={`swatch ${active ? "active" : ""}`}
                  aria-pressed={active}
                  aria-label={a.label}
                  onClick={() => onChange({ ...appearance, accent: a.id })}
                >
                  <span className="swatch-dot" style={{ background: a.color, color: a.onColor }}>
                    {active && <CheckIcon size={18} />}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="swatch-current">
            Выбранный цвет: <strong>{ACCENTS.find((a) => a.id === appearance.accent)?.label}</strong>
          </p>
        </div>

        <div className="setting">
          <span className="setting-label">Размер шрифта</span>
          <div className="segments" role="group" aria-label="Размер шрифта">
            {FONT_SIZES.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`segment ${appearance.fontSize === f.id ? "active" : ""}`}
                aria-pressed={appearance.fontSize === f.id}
                onClick={() => onChange({ ...appearance, fontSize: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-sample">Так выглядит текст в приложении.</p>
        </div>

        <div className="setting">
          <span className="setting-label">Шрифт</span>
          <div className="segments segments-wrap" role="group" aria-label="Шрифт">
            {FONT_FAMILIES.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`segment ${appearance.fontFamily === f.id ? "active" : ""}`}
                aria-pressed={appearance.fontFamily === f.id}
                onClick={() => onChange({ ...appearance, fontFamily: f.id })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card form">
        <h3>Должность</h3>
        <p className="hint">
          Эти данные подставляются в разделе «Получение документов» и показываются там как справка.
        </p>
        <ProfileFields profile={profile} onChange={updateProfile} />
      </div>

      <div className="card form">
        <h3>Заработок</h3>
        <EarningsFields earn={earn} onChange={updateEarn} />
      </div>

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
        <div className="earn-rows">
          <div className="row">
            <span className="muted">Смен</span>
            <span>{stats.shifts}</span>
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
            <span className="muted">Всего часов</span>
            <span>
              <strong>{formatDuration(Math.round(stats.minutes))}</strong>
            </span>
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
            <span className="muted">Итого за период</span>
            <span>
              <strong>{formatMoney(stats.total)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="card form">
        <h3>Локомотивные бригады</h3>
        <p className="hint">
          Бригады, которые можно сразу подставить в разделе «Начало». Сохраняются ТЧМ и ТЧМП с табельными номерами.
        </p>

        {crews.length > 0 && (
          <div>
            {crews.map((c) => (
              <div className="crew-item" key={c.id}>
                <div className="crew-item-text">
                  <strong>{c.name}</strong>
                  <span>
                    ТЧМ: {crewPersonText(c.tchmName, c.tchmTab) || "—"} · ТЧМП: {
                      crewPersonText(c.tchmpName, c.tchmpTab) || "—"
                    }
                  </span>
                </div>
                <button
                  type="button"
                  className="btn icon"
                  onClick={() => removeCrew(c.id)}
                  aria-label={`Удалить бригаду «${c.name}»`}
                >
                  <TrashIcon size={18} />
                </button>
              </div>
            ))}
          </div>
        )}

        <form className="form" onSubmit={addCrew}>
          <input
            value={crewName}
            onChange={(e) => setCrewName(e.target.value)}
            placeholder="Название бригады"
            aria-label="Название бригады"
            maxLength={80}
          />
          <div className="grid-2">
            <label className="field">
              <span className="field-label">ТЧМ — фамилия</span>
              <input
                value={crewTchmName}
                onChange={(e) => setCrewTchmName(e.target.value)}
                placeholder="Фамилия"
                maxLength={60}
              />
            </label>
            <label className="field">
              <span className="field-label">ТЧМ — табельный №</span>
              <input
                value={crewTchmTab}
                onChange={(e) => setCrewTchmTab(e.target.value)}
                inputMode="numeric"
                placeholder="Табельный №"
                maxLength={20}
              />
            </label>
            <label className="field">
              <span className="field-label">ТЧМП — фамилия</span>
              <input
                value={crewTchmpName}
                onChange={(e) => setCrewTchmpName(e.target.value)}
                placeholder="Фамилия"
                maxLength={60}
              />
            </label>
            <label className="field">
              <span className="field-label">ТЧМП — табельный №</span>
              <input
                value={crewTchmpTab}
                onChange={(e) => setCrewTchmpTab(e.target.value)}
                inputMode="numeric"
                placeholder="Табельный №"
                maxLength={20}
              />
            </label>
          </div>
          <button
            className="btn primary"
            type="submit"
            disabled={
              !crewName.trim() ||
              ((crewTchmName.trim() === "" && crewTchmTab.trim() === "") &&
                (crewTchmpName.trim() === "" && crewTchmpTab.trim() === ""))
            }
          >
            Добавить бригаду
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Хранилище</h3>
        <div className="row">
          <span className="muted">Данные на устройстве</span>
          <span>{kb} КБ</span>
        </div>
        <div className="row">
          <span className="muted">Поездок</span>
          <span>{tripsCount}</span>
        </div>
        <div className="row">
          <span className="muted">Заметок</span>
          <span>{notesCount}</span>
        </div>
      </div>

      <CloudBackupCard />

      <div className="card form">
        <h3>Обновления</h3>
        <label className="check-row">
          <input
            type="checkbox"
            checked={trackUpdates}
            onChange={(e) => {
              const next = e.target.checked;
              setTrackUpdates(next);
              saveUpdatePrefs({ tracking: next });
            }}
          />
          <span>Проверять обновления при открытии</span>
        </label>
        <p className="hint">
          Если при открытии доступна новая версия, вверху появится уведомление со ссылкой на скачивание. Интернет
          нужен только для проверки.
        </p>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onCheckUpdates} disabled={checking}>
            {checking ? "Проверяю…" : "Проверить обновления"}
          </button>
        </div>
        {updateMsg && (
          <p
            className={`cloud-msg ${updateMsg.kind === "err" ? "err" : updateMsg.kind === "ok" ? "ok" : ""}`}
            role={updateMsg.kind === "err" ? "alert" : "status"}
          >
            {updateMsg.text}
            {updateMsg.url && (
              <>
                {" "}
                <button type="button" className="link-btn" onClick={() => void openExternal(updateMsg.url!)}>
                  Скачать
                </button>
              </>
            )}
          </p>
        )}
      </div>

      <div className="card">
        <h3>О приложении</h3>
        <div className="row">
          <span className="muted">Название</span>
          <span>Помощник машиниста</span>
        </div>
        <div className="row">
          <span className="muted">Версия</span>
          <span>{APP_VERSION}</span>
        </div>
      </div>
    </section>
  );
}
