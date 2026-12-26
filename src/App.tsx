import { useEffect, useState } from "react";
import { applyAppearance, loadAppearance, loadOnboardingDone, saveAppearance, saveOnboardingDone, type Appearance } from "./lib/settings";
import { STORAGE_ERROR_EVENT } from "./lib/storage";
import { APP_VERSION, checkForUpdate, loadUpdatePrefs, openExternal, type UpdateInfo } from "./lib/updates";
import { getCloudStatus, initCloudSync, resolveConflict, subscribeCloudStatus, type CloudStatus } from "./lib/cloudSync";
import TripsScreen from "./screens/TripsScreen";
import CalendarScreen from "./screens/CalendarScreen";
import StatsScreen from "./screens/StatsScreen";
import NotesScreen from "./screens/NotesScreen";
import SettingsScreen from "./screens/SettingsScreen";
import OnboardingScreen from "./screens/OnboardingScreen";
import { CalendarIcon, GearIcon, NoteIcon, RouteIcon, StatsIcon, TrainIcon } from "./components/icons";

type Tab = "trips" | "calendar" | "stats" | "notes" | "settings";

const TAB_TITLES: Record<Tab, string> = {
  trips: "Поездки",
  calendar: "Календарь",
  stats: "Статистика",
  notes: "Заметки",
  settings: "Настройки",
};

export default function App() {
  const [tab, setTab] = useState<Tab>("trips");
  const [appearance, setAppearance] = useState<Appearance>(() => loadAppearance());
  const [saveError, setSaveError] = useState(false);
  const [editingTrip, setEditingTrip] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [onboarded, setOnboarded] = useState(() => loadOnboardingDone());
  const [cloud, setCloud] = useState<CloudStatus>(() => getCloudStatus());

  useEffect(() => {
    if (!loadUpdatePrefs().tracking) return;
    let alive = true;
    const timer = setTimeout(() => {
      checkForUpdate()
        .then((r) => {
          if (alive && r.status === "update") setUpdate(r.info);
        })
        .catch(() => {});
    }, 800);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => subscribeCloudStatus(setCloud), []);

  useEffect(() => initCloudSync(), []);

  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    const onError = () => setSaveError(true);
    window.addEventListener(STORAGE_ERROR_EVENT, onError);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onError);
  }, []);

  const updateAppearance = (next: Appearance) => {
    setAppearance(next);
    saveAppearance(next);
  };

  const openTab = (next: Tab) => {
    setTab(next);
    setEditingTrip(false);
  };

  const finishOnboarding = () => {
    saveOnboardingDone();
    setOnboarded(true);
  };

  if (!onboarded) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="logo" aria-hidden="true">
            <TrainIcon size={22} />
          </div>
          <div className="topbar-text">
            <h1>Помощник машиниста</h1>
            <p className="subtitle">Первый запуск</p>
          </div>
        </header>
        <main className="content">
          <OnboardingScreen onDone={finishOnboarding} />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo" aria-hidden="true">
          <TrainIcon size={22} />
        </div>
        <div className="topbar-text">
          <h1>Помощник машиниста</h1>
          <p className="subtitle">{TAB_TITLES[tab]}</p>
        </div>
      </header>

      {saveError && (
        <div className="alert" role="alert">
          <span>Не удалось сохранить данные. Проверьте свободное место на устройстве.</span>
          <button className="alert-close" onClick={() => setSaveError(false)} aria-label="Закрыть сообщение">
            ×
          </button>
        </div>
      )}

      {cloud.conflict && (
        <div className="update-banner" role="status">
          <div className="update-banner-text">
            <strong>В облаке есть копия данных</strong>
            <span>
              От {cloud.conflict.savedAtText}: поездок — {cloud.conflict.trips}, заметок — {cloud.conflict.notes}.
              Загрузить её или сохранить свои данные в облако?
            </span>
          </div>
          <div className="update-banner-actions">
            <button
              type="button"
              className="btn primary"
              disabled={cloud.busy}
              onClick={() =>
                void resolveConflict("cloud")
                  .then((o) => {
                    if (o === "restored") window.location.reload();
                  })
                  .catch(() => {})
              }
            >
              Из облака
            </button>
            <button
              type="button"
              className="btn secondary"
              disabled={cloud.busy}
              onClick={() => void resolveConflict("local").catch(() => {})}
            >
              Сохранить свои
            </button>
          </div>
        </div>
      )}

      {update && !updateDismissed && (
        <div className="update-banner" role="status">
          <div className="update-banner-text">
            <strong>
              Доступно обновление {update.version}
              {update.prerelease ? " (бета)" : ""}
            </strong>
            <span>У вас версия {APP_VERSION}. Нажмите «Скачать», установите новый APK.</span>
          </div>
          <div className="update-banner-actions">
            <button type="button" className="btn primary" onClick={() => void openExternal(update.url)}>
              Скачать
            </button>
            <button
              type="button"
              className="alert-close"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Скрыть уведомление"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <main className={`content ${editingTrip ? "content-flush" : ""}`}>
        {tab === "trips" && <TripsScreen onEditingChange={setEditingTrip} />}
        {tab === "calendar" && <CalendarScreen onEditingChange={setEditingTrip} />}
        {tab === "stats" && <StatsScreen />}
        {tab === "notes" && <NotesScreen />}
        {tab === "settings" && <SettingsScreen appearance={appearance} onChange={updateAppearance} />}
      </main>

      {!editingTrip && (
        <nav className="tabbar" aria-label="Разделы">
          <TabButton active={tab === "trips"} onClick={() => openTab("trips")} label="Поездки" icon={<RouteIcon />} />
          <TabButton
            active={tab === "calendar"}
            onClick={() => openTab("calendar")}
            label="Календарь"
            icon={<CalendarIcon />}
          />
          <TabButton active={tab === "stats"} onClick={() => openTab("stats")} label="Статистика" icon={<StatsIcon />} />
          <TabButton active={tab === "notes"} onClick={() => openTab("notes")} label="Заметки" icon={<NoteIcon />} />
          <TabButton active={tab === "settings"} onClick={() => openTab("settings")} label="Настройки" icon={<GearIcon />} />
        </nav>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button className={`tab ${active ? "active" : ""}`} onClick={onClick} aria-current={active ? "page" : undefined}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
