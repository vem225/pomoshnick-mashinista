import { useState } from "react";
import { EarningsFields, ProfileFields } from "../components/SettingsFields";
import { loadEarnings, saveEarnings, type EarningsSettings } from "../lib/earnings";
import { loadDriverProfile, saveDriverProfile, type DriverProfile } from "../lib/settings";
import { getAccount } from "../lib/cloud";
import { signInAndSync } from "../lib/cloudSync";

/** Первый запуск: предлагаем сразу заполнить «Должность» и «Заработок». */
export default function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const [profile, setProfile] = useState<DriverProfile>(() => loadDriverProfile());
  const [earn, setEarn] = useState<EarningsSettings>(() => loadEarnings());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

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

  const onCloudSignIn = async () => {
    if (cloudBusy) return;
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      const outcome = await signInAndSync();
      if (outcome === "restored") {
        setCloudMsg({ kind: "ok", text: "Данные загружены из облака. Открываю приложение заново…" });
        window.setTimeout(() => window.location.reload(), 700);
        return;
      }
      const acc = getAccount();
      setCloudMsg({
        kind: "ok",
        text: `Вход выполнен${acc?.email ? `: ${acc.email}` : ""}. Теперь данные сами сохраняются в Google Диск.`,
      });
    } catch (e) {
      setCloudMsg({
        kind: "err",
        text: e instanceof Error ? e.message : "Не удалось войти через Google. Попробуйте ещё раз.",
      });
    } finally {
      setCloudBusy(false);
    }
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
        <h3>Уже пользовались приложением?</h3>
        <p className="hint">
          Войдите через Google — данные загрузятся из облака. Копия хранится в скрытой папке приложения на вашем
          Google Диске и дальше обновляется сама.
        </p>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onCloudSignIn} disabled={cloudBusy}>
            {cloudBusy ? "Открываю Google…" : "Войти через Google и восстановить"}
          </button>
        </div>
        {cloudMsg && (
          <p className={`cloud-msg ${cloudMsg.kind === "ok" ? "ok" : "err"}`} role={cloudMsg.kind === "err" ? "alert" : "status"}>
            {cloudMsg.text}
          </p>
        )}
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
