/**
 * Облачная копия данных в Google Диске.
 *
 * Копия — один JSON-файл со всеми данными приложения (ключи localStorage с префиксом «pm:»).
 * Файл лежит в скрытой папке приложения на Google Диске (appDataFolder): виден только
 * приложению и доступен на всех устройствах, где выполнен вход в тот же аккаунт Google.
 *
 * Вход — через сайт приложения: пользователь нажимает «Войти через Google», открывается
 * обычная страница входа Google. Ключи приложения (ID клиента и секрет) хранятся на сайте,
 * в приложении их нет. На устройстве остаётся только долгий токен входа.
 */

import { SITE_URL } from "./site";

const REFRESH_KEY = "pmc:google-refresh";
const ACCOUNT_KEY = "pmc:google-account";
const LAST_KEY = "pmc:last-backup";
const SYNC_KEY = "pmc:sync";
const PENDING_KEY = "pmc:google-pending";
const LEGACY_CLIENT_KEY = "pmc:google-client";

const BACKUP_NAME = "pomoshchnik-mashinista-backup.json";
const APP_ID = "pomoshchnik-mashinista";
const BACKUP_VERSION = 1;
const DATA_PREFIX = "pm:";

const DRIVE_FILES = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

export type Backup = {
  app: string;
  version: number;
  savedAt: string;
  data: Record<string, string>;
};

export type BackupInfo = {
  savedAtText: string;
  trips: number;
  notes: number;
};

export type Account = { email: string; name: string };

/** Состояние синхронизации на этом устройстве. */
export type SyncState = {
  lastSyncedAt: string; // savedAt копии при последней синхронизации
  cloudModifiedAt: string; // modifiedTime файла в Google Диске при последней синхронизации
  dirty: boolean; // на устройстве есть изменения, которых ещё нет в облаке
  auto: boolean; // сохранять изменения в облако автоматически
};

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function readRaw<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    return value === null || value === undefined ? fallback : (value as T);
  } catch {
    return fallback;
  }
}

function writeRaw(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeRaw(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getLastBackup(): string {
  try {
    return localStorage.getItem(LAST_KEY) ?? "";
  } catch {
    return "";
  }
}

export function formatSaved(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Собрать копию всех данных приложения. */
export function makeBackup(): Backup {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(DATA_PREFIX)) continue;
    data[key] = localStorage.getItem(key) ?? "";
  }
  return { app: APP_ID, version: BACKUP_VERSION, savedAt: new Date().toISOString(), data };
}

function countItems(raw: string | undefined): number {
  if (!raw) return 0;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export function summarizeBackup(b: Backup): BackupInfo {
  return {
    savedAtText: formatSaved(b.savedAt),
    trips: countItems(b.data["pm:trips"]),
    notes: countItems(b.data["pm:notes"]),
  };
}

export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Файл копии повреждён: это не JSON.");
  }
  if (typeof raw !== "object" || raw === null) throw new Error("Файл копии не подходит.");
  const r = raw as Record<string, unknown>;
  if (r.app !== APP_ID) throw new Error("Файл копии не от этого приложения.");
  if (typeof r.savedAt !== "string" || typeof r.data !== "object" || r.data === null) {
    throw new Error("Файл копии не подходит.");
  }
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(r.data as Record<string, unknown>)) {
    if (!key.startsWith(DATA_PREFIX) || typeof value !== "string") continue;
    data[key] = value;
  }
  return { app: APP_ID, version: Number(r.version) || BACKUP_VERSION, savedAt: r.savedAt, data };
}

/** Заменить все данные приложения на данные из копии. При ошибке возвращает прежние данные. */
export function applyBackup(b: Backup): void {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(DATA_PREFIX)) keys.push(key);
  }
  const previous = new Map<string, string>();
  for (const key of keys) previous.set(key, localStorage.getItem(key) ?? "");
  try {
    for (const key of keys) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(b.data)) {
      if (!key.startsWith(DATA_PREFIX)) continue;
      localStorage.setItem(key, value);
    }
  } catch {
    // Не хватило места или хранилище недоступно — возвращаем всё как было.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(DATA_PREFIX)) localStorage.removeItem(key);
    }
    for (const [key, value] of previous) {
      try {
        localStorage.setItem(key, value);
      } catch {
        // ignore
      }
    }
    throw new Error("Не удалось записать данные из копии: не хватает места на устройстве. Прежние данные сохранены.");
  }
}

/** Есть ли на устройстве поездки, заметки или ручные смены. */
export function hasLocalContent(): boolean {
  for (const key of ["pm:trips", "pm:notes", "pm:manualShifts"]) {
    let raw = "";
    try {
      raw = localStorage.getItem(key) ?? "[]";
    } catch {
      raw = "[]";
    }
    if (countItems(raw) > 0) return true;
  }
  return false;
}

/** Есть ли на устройстве хоть какие-то данные пользователя (включая профиль и заработок). */
export function hasLocalUserData(): boolean {
  if (hasLocalContent()) return true;
  for (const key of ["pm:driverProfile", "pm:earnings"]) {
    try {
      if (localStorage.getItem(key) !== null) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

/* ===================== Сессия входа ===================== */

export function getAccount(): Account | null {
  const raw = readRaw<Partial<Account> | null>(ACCOUNT_KEY, null);
  if (!raw || typeof raw !== "object") return null;
  return {
    email: typeof raw.email === "string" ? raw.email : "",
    name: typeof raw.name === "string" ? raw.name : "",
  };
}

function getRefreshToken(): string {
  try {
    return localStorage.getItem(REFRESH_KEY) ?? "";
  } catch {
    return "";
  }
}

export function isSignedIn(): boolean {
  return getRefreshToken() !== "";
}

export function getSyncState(): SyncState {
  const raw = readRaw<Partial<SyncState>>(SYNC_KEY, {});
  return {
    lastSyncedAt: typeof raw.lastSyncedAt === "string" ? raw.lastSyncedAt : "",
    cloudModifiedAt: typeof raw.cloudModifiedAt === "string" ? raw.cloudModifiedAt : "",
    dirty: raw.dirty === true,
    auto: raw.auto !== false,
  };
}

export function saveSyncState(next: SyncState): void {
  writeRaw(SYNC_KEY, next);
}

export function updateSyncState(patch: Partial<SyncState>): SyncState {
  const next = { ...getSyncState(), ...patch };
  saveSyncState(next);
  return next;
}

/** Убрать данные входа прежней версии (ID клиента и сессию без аккаунта). */
export function cleanupLegacyAuth(): void {
  removeRaw(LEGACY_CLIENT_KEY);
  if (getRefreshToken() && !getAccount()) removeRaw(REFRESH_KEY);
}

export function signOut(): void {
  forgetSession();
  const st = getSyncState();
  saveSyncState({ lastSyncedAt: "", cloudModifiedAt: "", dirty: hasLocalContent(), auto: st.auto });
}

let tokenCache: { token: string; expiresAt: number } | null = null;

function forgetSession(): void {
  tokenCache = null;
  removeRaw(REFRESH_KEY);
  removeRaw(ACCOUNT_KEY);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDeviceId(): string {
  const bytes = new Uint8Array(16);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function postForm(url: string, body: URLSearchParams): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
}

type PollData = {
  status?: string;
  refreshToken?: string;
  account?: { email?: string; name?: string };
  message?: string;
};

type PendingSignIn = { device: string; at: number };

const signInEvents: string[] = [];

function logSignIn(text: string): void {
  try {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    signInEvents.push(`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${text}`);
    if (signInEvents.length > 16) signInEvents.splice(0, signInEvents.length - 16);
    window.dispatchEvent(new Event("pm:cloud-log"));
  } catch {
    // ignore
  }
}

/** Последние шаги входа — для диагностики на устройстве. */
export function getSignInLog(): string[] {
  return [...signInEvents];
}

/** Вызов команды Android-приложения (в браузере возвращает null). */
async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<T>(cmd, args);
  } catch {
    return null;
  }
}

async function getPendingSignIn(): Promise<PendingSignIn | null> {
  if (isTauri()) {
    const native = await tauriInvoke<string | null>("get_pending_signin");
    if (native) {
      try {
        const parsed = JSON.parse(native) as Partial<PendingSignIn>;
        if (typeof parsed.device === "string" && parsed.device) {
          return { device: parsed.device, at: typeof parsed.at === "number" ? parsed.at : 0 };
        }
      } catch {
        // ignore
      }
    }
  }
  const raw = readRaw<Partial<PendingSignIn> | null>(PENDING_KEY, null);
  if (!raw || typeof raw.device !== "string" || raw.device === "") return null;
  return { device: raw.device, at: typeof raw.at === "number" ? raw.at : 0 };
}

async function setPendingSignIn(device: string): Promise<void> {
  const value = { device, at: Date.now() };
  writeRaw(PENDING_KEY, value);
  // На Android дополнительно пишем файл в папку приложения: localStorage может не успеть сохраниться на диск.
  await tauriInvoke("set_pending_signin", { data: JSON.stringify(value) });
}

async function clearPendingSignIn(): Promise<void> {
  removeRaw(PENDING_KEY);
  await tauriInvoke("clear_pending_signin");
}

/** Есть ли незавершённая попытка входа. */
export async function hasPendingSignIn(): Promise<boolean> {
  return (await getPendingSignIn()) !== null;
}

async function pollSignIn(device: string): Promise<PollData | null> {
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}/oauth/poll?device=${encodeURIComponent(device)}`, { cache: "no-store" });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  try {
    const data = (await res.json()) as PollData;
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

/** Сохранить вход на устройстве. */
function storeSession(data: PollData): Account {
  if (typeof data.refreshToken !== "string" || data.refreshToken === "") {
    throw new Error(data.message || "Вход через Google не выполнен.");
  }
  const account: Account = {
    email: typeof data.account?.email === "string" ? data.account.email : "",
    name: typeof data.account?.name === "string" ? data.account.name : "",
  };
  try {
    localStorage.setItem(REFRESH_KEY, data.refreshToken);
  } catch {
    throw new Error("Не удалось сохранить вход на устройстве.");
  }
  writeRaw(ACCOUNT_KEY, account);
  tokenCache = null;
  logSignIn("Вход сохранён на устройстве");
  try {
    window.dispatchEvent(new Event("pm:cloud-session"));
  } catch {
    // ignore
  }
  return account;
}

/**
 * Завершить вход, начатый до перезапуска приложения или до возврата из браузера.
 * Номер попытки входа хранится на устройстве (в Android — ещё и файлом),
 * поэтому вход не теряется, если Android закрыл приложение, пока пользователь был в браузере.
 */
export async function resumePendingSignIn(): Promise<Account | null> {
  if (isSignedIn()) {
    await clearPendingSignIn();
    return null;
  }
  const pending = await getPendingSignIn();
  if (!pending) return null;
  if (pending.at && Date.now() - pending.at > 12 * 60 * 1000) {
    logSignIn("Незавершённый вход устарел");
    await clearPendingSignIn();
    return null;
  }
  logSignIn("Проверяю незавершённый вход");
  const data = await pollSignIn(pending.device);
  if (!data) {
    logSignIn("Нет связи с сайтом входа");
    return null;
  }
  if (data.status === "pending") return null;
  await clearPendingSignIn();
  if (data.status === "ok" && typeof data.refreshToken === "string" && data.refreshToken) {
    const acc = storeSession(data);
    logSignIn("Вход завершён после возврата в приложение");
    return acc;
  }
  logSignIn(`Вход не удался: ${data.message || data.status || "нет ответа"}`);
  return null;
}

/** Войти через Google: открыть страницу входа и дождаться ответа сайта приложения. */
export async function signInWithGoogle(): Promise<Account> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Нет интернета. Подключитесь к сети и попробуйте снова.");
  }
  const device = randomDeviceId();
  await setPendingSignIn(device);
  logSignIn("Начинаю вход через Google");
  const startUrl = `${SITE_URL}/oauth/start?device=${device}`;
  let popup: Window | null = null;
  if (isTauri()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("open_external_url", { url: startUrl });
      logSignIn("Открыл страницу Google в браузере");
    } catch (e) {
      logSignIn("Не удалось открыть браузер");
      await clearPendingSignIn();
      throw e;
    }
  } else {
    popup = window.open(startUrl, "pm-google-signin", "width=520,height=700");
    if (!popup) {
      await clearPendingSignIn();
      throw new Error("Окно входа не открылось. Разрешите всплывающие окна и попробуйте снова.");
    }
  }
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(1500);
    const pending = await getPendingSignIn();
    if (!pending || pending.device !== device) {
      // Вход уже завершён при возврате в приложение (например, после перезапуска страницы).
      if (isSignedIn()) {
        const acc = getAccount();
        if (acc) {
          try {
            if (popup && !popup.closed) popup.close();
          } catch {
            // ignore
          }
          return acc;
        }
      }
      logSignIn("Попытка входа прервана");
      throw new Error("Вход через Google не выполнен. Попробуйте ещё раз.");
    }
    const data = await pollSignIn(device);
    if (!data || data.status === "pending") {
      if (popup && popup.closed) {
        logSignIn("Окно входа закрыто");
        await clearPendingSignIn();
        throw new Error("Вход отменён: окно закрыто.");
      }
      continue;
    }
    await clearPendingSignIn();
    if (data.status === "ok" && typeof data.refreshToken === "string" && data.refreshToken) {
      logSignIn("Сайт подтвердил вход");
      const account = storeSession(data);
      try {
        if (popup && !popup.closed) popup.close();
      } catch {
        // ignore
      }
      return account;
    }
    logSignIn(`Вход не удался: ${data.message || data.status || "нет ответа"}`);
    throw new Error(data.message || "Вход через Google не выполнен.");
  }
  logSignIn("Время на вход истекло");
  await clearPendingSignIn();
  throw new Error("Время на вход истекло. Попробуйте ещё раз.");
}

/** Короткий токен доступа к Google Диску (через сайт приложения). */
async function refreshAccessToken(): Promise<string> {
  const rt = getRefreshToken();
  if (!rt) throw new Error("Сначала войдите через Google.");
  let res: Response;
  try {
    res = await postForm(`${SITE_URL}/oauth/refresh`, new URLSearchParams({ refresh_token: rt }));
  } catch {
    throw new Error("Нет связи с облаком. Проверьте интернет и попробуйте снова.");
  }
  let data: { accessToken?: string; expiresIn?: number; error?: string } = {};
  try {
    data = await res.json();
  } catch {
    // ignore
  }
  if (!res.ok || !data.accessToken) {
    if (data.error === "invalid_grant" || data.error === "invalid_request" || res.status === 400) {
      logSignIn(`Google отклонил вход: ${data.error || res.status}`);
      forgetSession();
      throw new Error("Вход в Google истёк. Войдите снова.");
    }
    logSignIn(`Google не выдал доступ: ${data.error || res.status}`);
    throw new Error("Не удалось подтвердить вход в Google. Попробуйте ещё раз.");
  }
  const ttlSec = Math.max(60, Number(data.expiresIn) || 3600);
  tokenCache = { token: data.accessToken, expiresAt: Date.now() + Math.max(30, ttlSec - 60) * 1000 };
  return data.accessToken;
}

async function getAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now()) return tokenCache.token;
  return refreshAccessToken();
}

/* ===================== Google Диск ===================== */

type DriveFile = { id?: string; name?: string; modifiedTime?: string };

export type CloudFile = { id: string; modifiedTime: string };

async function driveFetch(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await getAccessToken();
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("Нет связи с Google Диском. Проверьте интернет и попробуйте снова.");
  }
  if (res.status === 401 && retry) {
    tokenCache = null;
    return driveFetch(url, init, false);
  }
  return res;
}

async function driveError(res: Response, fallback: string): Promise<Error> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    detail = j?.error?.message ?? "";
  } catch {
    // ignore
  }
  if (res.status === 401) return new Error("Доступ к Google истёк. Войдите снова.");
  if (res.status === 403 || res.status === 404) {
    return new Error(
      "Google Диск не принял запрос. Проверьте, что в проекте включена «Google Drive API»." +
        (detail ? ` (${detail})` : "")
    );
  }
  return new Error(`${fallback}${detail ? `: ${detail}` : ` (${res.status})`}.`);
}

/** Найти файл копии в скрытой папке приложения. */
export async function findCloudBackup(): Promise<CloudFile | null> {
  const params = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${BACKUP_NAME}' and trashed=false`,
    fields: "files(id,name,modifiedTime)",
  });
  const res = await driveFetch(`${DRIVE_FILES}?${params.toString()}`);
  if (!res.ok) throw await driveError(res, "Не удалось проверить копию в Google Диске");
  let data: { files?: DriveFile[] } = {};
  try {
    data = (await res.json()) as { files?: DriveFile[] };
  } catch {
    data = {};
  }
  const f = data.files && data.files.length > 0 ? data.files[0] : null;
  if (!f || typeof f.id !== "string") return null;
  return { id: f.id, modifiedTime: typeof f.modifiedTime === "string" ? f.modifiedTime : "" };
}

async function uploadBackupFile(existingId: string, text: string): Promise<CloudFile> {
  const boundary = `pm${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const metadata = existingId
    ? { name: BACKUP_NAME, mimeType: "application/json" }
    : { name: BACKUP_NAME, mimeType: "application/json", parents: ["appDataFolder"] };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${text}\r\n` +
    `--${boundary}--`;
  const url = existingId
    ? `${DRIVE_UPLOAD}/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,modifiedTime`
    : `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,modifiedTime`;
  const res = await driveFetch(url, {
    method: existingId ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw await driveError(res, "Не удалось сохранить копию в Google Диск");
  let data: DriveFile = {};
  try {
    data = (await res.json()) as DriveFile;
  } catch {
    data = {};
  }
  if (typeof data.id !== "string") throw new Error("Google Диск не вернул данные о сохранённой копии.");
  return { id: data.id, modifiedTime: typeof data.modifiedTime === "string" ? data.modifiedTime : "" };
}

/** Скачать копию из Google Диска. */
export async function downloadCloudBackup(
  file?: CloudFile
): Promise<{ backup: Backup; file: CloudFile } | null> {
  const f = file ?? (await findCloudBackup());
  if (!f) return null;
  const res = await driveFetch(`${DRIVE_FILES}/${encodeURIComponent(f.id)}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) throw await driveError(res, "Не удалось скачать копию из Google Диска");
  const text = await res.text();
  return { backup: parseBackup(text), file: f };
}

/** Сохранить все данные приложения в Google Диск. */
export async function saveToCloud(): Promise<Backup> {
  const backup = makeBackup();
  const existing = await findCloudBackup();
  const saved = await uploadBackupFile(existing?.id ?? "", JSON.stringify(backup));
  try {
    localStorage.setItem(LAST_KEY, backup.savedAt);
  } catch {
    // ignore
  }
  const st = getSyncState();
  saveSyncState({ ...st, lastSyncedAt: backup.savedAt, cloudModifiedAt: saved.modifiedTime, dirty: false });
  return backup;
}

/** Загрузить копию из Google Диска и заменить ею данные на устройстве. */
export async function restoreFromCloud(file?: CloudFile): Promise<Backup> {
  const got = await downloadCloudBackup(file);
  if (!got) throw new Error("В Google Диске пока нет копии. Сначала нажмите «Сохранить в облако».");
  applyBackup(got.backup);
  try {
    localStorage.setItem(LAST_KEY, got.backup.savedAt);
  } catch {
    // ignore
  }
  const st = getSyncState();
  saveSyncState({ ...st, lastSyncedAt: got.backup.savedAt, cloudModifiedAt: got.file.modifiedTime, dirty: false });
  return got.backup;
}
