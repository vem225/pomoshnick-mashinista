/**
 * Автоматическая синхронизация с Google Диском.
 *
 * Как в играх: вошёл через Google — изменения сами уходят в облако, а на новом
 * устройстве данные сами подтягиваются из облака.
 *
 * Правила:
 * - На устройстве нет поездок, заметок и смен, а в облаке копия есть → копия
 *   загружается сама (после входа или при открытии).
 * - В облаке копия новее, а на устройстве ничего не меняли → копия загружается сама.
 * - Меняли и там, и там → приложение спрашивает, что оставить (баннер вверху).
 * - Изменили только на устройстве → изменения сами уходят в облако (через пару секунд).
 */

import { LOCAL_CHANGE_EVENT } from "./storage";
import {
  downloadCloudBackup,
  findCloudBackup,
  getSyncState,
  hasLocalContent,
  isSignedIn,
  restoreFromCloud,
  hasPendingSignIn,
  resumePendingSignIn,
  saveToCloud,
  signInWithGoogle,
  summarizeBackup,
  updateSyncState,
  cleanupLegacyAuth,
  type Backup,
  type CloudFile,
} from "./cloud";

export type CloudConflict = {
  file: CloudFile;
  backup: Backup;
  savedAtText: string;
  trips: number;
  notes: number;
};

export type CloudStatus = {
  conflict: CloudConflict | null;
  busy: boolean;
  lastError: string;
};

export type CloudOutcome = "restored" | "uploaded" | "conflict" | "idle";

let status: CloudStatus = { conflict: null, busy: false, lastError: "" };
const listeners = new Set<(s: CloudStatus) => void>();

export function getCloudStatus(): CloudStatus {
  return status;
}

export function subscribeCloudStatus(cb: (s: CloudStatus) => void): () => void {
  listeners.add(cb);
  cb(status);
  return () => {
    listeners.delete(cb);
  };
}

function setStatus(patch: Partial<CloudStatus>): void {
  status = { ...status, ...patch };
  for (const cb of listeners) cb(status);
}

export function clearCloudConflict(): void {
  if (status.conflict) setStatus({ conflict: null });
}

function reloadSoon(): void {
  window.setTimeout(() => {
    try {
      window.location.reload();
    } catch {
      // ignore
    }
  }, 500);
}

let autoTimer: number | null = null;
let syncing: Promise<CloudOutcome> | null = null;

/** Отметить, что данные на устройстве изменились. */
export function markCloudDirty(): void {
  const st = getSyncState();
  if (!st.dirty) updateSyncState({ dirty: true });
  scheduleAutoSave();
}

function scheduleAutoSave(): void {
  if (!isSignedIn()) return;
  if (!getSyncState().auto) return;
  if (typeof window === "undefined") return;
  if (autoTimer !== null) window.clearTimeout(autoTimer);
  autoTimer = window.setTimeout(() => {
    autoTimer = null;
    void syncNow(true).catch(() => {});
  }, 2500);
}

/** Главная сверка с облаком. Возвращает, что произошло. */
export async function syncNow(auto = false): Promise<CloudOutcome> {
  if (!isSignedIn()) return "idle";
  if (auto && status.conflict) return "conflict";
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      setStatus({ busy: true, lastError: "" });
      const st = getSyncState();
      const file = await findCloudBackup();
      if (!file) {
        if (st.dirty || hasLocalContent() || st.lastSyncedAt) {
          await saveToCloud();
          return "uploaded";
        }
        return "idle";
      }
      const cloudChanged = file.modifiedTime !== st.cloudModifiedAt;
      const localContent = hasLocalContent();
      // Это устройство ещё не сверялось с облаком.
      if (!st.lastSyncedAt) {
        if (!localContent) {
          await restoreFromCloud(file);
          return "restored";
        }
        const got = await downloadCloudBackup(file);
        if (!got) return "idle";
        const info = summarizeBackup(got.backup);
        setStatus({
          conflict: { file, backup: got.backup, savedAtText: info.savedAtText, trips: info.trips, notes: info.notes },
        });
        return "conflict";
      }
      if (cloudChanged) {
        if (st.dirty) {
          const got = await downloadCloudBackup(file);
          if (!got) return "idle";
          const info = summarizeBackup(got.backup);
          setStatus({
            conflict: { file, backup: got.backup, savedAtText: info.savedAtText, trips: info.trips, notes: info.notes },
          });
          return "conflict";
        }
        await restoreFromCloud(file);
        return "restored";
      }
      if (st.dirty) {
        await saveToCloud();
        return "uploaded";
      }
      return "idle";
    } catch (e) {
      setStatus({ lastError: e instanceof Error ? e.message : "Не удалось синхронизироваться с облаком." });
      throw e;
    } finally {
      setStatus({ busy: false });
      syncing = null;
    }
  })();
  return syncing;
}

/** Войти через Google и сразу сверить данные с облаком. */
export async function signInAndSync(): Promise<CloudOutcome> {
  await signInWithGoogle();
  setStatus({ conflict: null, lastError: "" });
  if (hasLocalContent()) updateSyncState({ dirty: true });
  return syncNow(true);
}

/** Решить спор: загрузить копию из облака или сохранить свои данные в облако. */
export async function resolveConflict(choice: "cloud" | "local"): Promise<CloudOutcome> {
  const c = status.conflict;
  if (!c) return "idle";
  if (choice === "cloud") {
    setStatus({ busy: true, lastError: "" });
    try {
      await restoreFromCloud(c.file);
      setStatus({ conflict: null });
      return "restored";
    } finally {
      setStatus({ busy: false });
    }
  }
  setStatus({ conflict: null, busy: true, lastError: "" });
  try {
    await saveToCloud();
    return "uploaded";
  } catch (e) {
    setStatus({ lastError: e instanceof Error ? e.message : "Не удалось сохранить данные в облако." });
    throw e;
  } finally {
    setStatus({ busy: false });
  }
}

/** Запустить синхронизацию при открытии приложения. Возвращает функцию остановки. */
export function initCloudSync(): () => void {
  cleanupLegacyAuth();
  const onLocalChange = () => markCloudDirty();
  window.addEventListener(LOCAL_CHANGE_EVENT, onLocalChange);
  const onOnline = () => {
    if (isSignedIn()) scheduleAutoSave();
  };
  window.addEventListener("online", onOnline);

  // Возврат в приложение из браузера или запуск после закрытия: завершаем начатый вход.
  let resuming = false;
  let resumeTimer: number | null = null;
  const scheduleResume = (left: number): void => {
    if (isSignedIn()) {
      resuming = false;
      return;
    }
    resuming = true;
    void resumePendingSignIn()
      .then(async (acc) => {
        if (acc) {
          resuming = false;
          setStatus({ conflict: null, lastError: "" });
          if (hasLocalContent()) updateSyncState({ dirty: true });
          if (!getSyncState().auto) return;
          syncNow(true)
            .then((outcome) => {
              if (outcome === "restored") reloadSoon();
            })
            .catch(() => {});
          return;
        }
        if (left > 0 && (await hasPendingSignIn())) {
          resumeTimer = window.setTimeout(() => scheduleResume(left - 1), 2000);
        } else {
          resuming = false;
        }
      })
      .catch(() => {
        resuming = false;
      });
  };
  const resume = () => {
    if (resuming || isSignedIn()) return;
    scheduleResume(10);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") resume();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  resume();

  const timer = window.setTimeout(() => {
    if (!isSignedIn()) return;
    if (!getSyncState().auto) return;
    syncNow(true)
      .then((outcome) => {
        if (outcome === "restored") reloadSoon();
      })
      .catch(() => {});
  }, 1200);
  return () => {
    window.removeEventListener(LOCAL_CHANGE_EVENT, onLocalChange);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", resume);
    window.clearTimeout(timer);
    if (resumeTimer !== null) window.clearTimeout(resumeTimer);
    if (autoTimer !== null) {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }
  };
}
