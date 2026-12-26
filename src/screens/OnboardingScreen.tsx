import { useState } from "react";
import { EarningsFields, ProfileFields } from "../components/SettingsFields";
import { loadEarnings, saveEarnings, type EarningsSettings } from "../lib/earnings";
import { loadDriverProfile, saveDriverProfile, type DriverProfile } from "../lib/settings";

/** Первый запуск: предлагаем сразу заполнить «Должность» и «Заработок». */
export default function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const [profile, setProfile] = useState<DriverProfile>(() => loadDriverProfile());
  const [earn, setEarn] = useState<EarningsSettings>(() => loadEarnings());

  const updateProfile = (patch: Partial<DriverProfile>) => {
    const next = { ...profile, ...patch };
    setProfile(next);
    saveDriverProfile(next);
  };

  const updateEarn = (patch: Partial<EarningsSettings>) => {
    const next = { ...earn, ...patch };
    setEarn(next);
    saveEarnings(next);
  };

  return (
    <section className="stack">
      <div className="card hero">
        <h2>Добро пожаловать!</h2>
        <p className="muted">
          Заполните основные настройки: сначала должность, потом заработок. Позже всё можно поменять в разделе
          «Настройки».
        </p>
      </div>

      <div className="card form">
        <h3>Должность</h3>
        <p className="hint">Эти данные подставляются в разделе «Получение документов».</p>
        <ProfileFields profile={profile} onChange={updateProfile} />
      </div>

      <div className="card form">
        <h3>Заработок</h3>
        <EarningsFields earn={earn} onChange={updateEarn} />
      </div>

      <div className="row-actions">
        <button type="button" className="btn primary" onClick={onDone}>
          Сохранить и начать
        </button>
        <button type="button" className="btn secondary" onClick={onDone}>
          Пропустить
        </button>
      </div>
    </section>
  );
}
