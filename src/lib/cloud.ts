/**
 * Резервная копия данных в Google Диске.
 *
 * Копия — это один JSON-файл со всеми данными приложения (ключи localStorage с префиксом «pm:»).
 * Файл лежит в скрытой папке приложения на Google Диске (appDataFolder), виден только приложению
 * и доступен на всех устройствах, где выполнен вход в тот же аккаунт Google.
 *
 * Вход в Google:
 * - сайт в браузере — через Google Identity Services (нужен клиент типа «Веб-приложение»);
 * - приложение Android — через браузер и локальный адрес 127.0.0.1 (нужен клиент типа «Приложение для компьютера»).
 */

const CLIENT_KEY = "pmc:google-client";
const REFRESH_KEY = "pmc:google-refresh";
const LAST_KEY = "pmc:last-backup";

const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const BACKUP_NAME = "pomoshchnik-mashinista-backup.json";
const APP_ID = "pomoshchnik-mashinista";
const BACKUP_VERSION = 1;
const DATA_PREFIX = "pm:";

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

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getClientId(): string {
  try {
    return localStorage.getItem(CLIENT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setClientId(id: string): void {
  try {
    if (id.trim()) localStorage.setItem(CLIENT_KEY, id.trim());
    else localStorage.removeItem(CLIENT_KEY);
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

/* ===================== Вход в Google ===================== */

let webToken: { token: string; expiresAt: number } | null = null;
let tauriToken: { token: string; expiresAt: number; clientId: string } | null = null;

function requireClientId(): string {
  const clientId = getClientId().trim();
  if (!clientId) {
    throw new Error("Сначала вставьте ID клиента Google в поле выше и сохраните его.");
  }
  return clientId;
}

function ensureOnline(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Нет интернета. Подключитесь к сети и попробуйте снова.");
  }
}

let gisLoading: Promise<void> | null = null;

function loadGis(): Promise<void> {
  const w = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (w.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoading) {
    gisLoading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisLoading = null;
        reject(new Error("Не удалось загрузить вход Google. Проверьте интернет и попробуйте снова."));
      };
      document.head.appendChild(script);
    });
  }
  return gisLoading;
}

type GisResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string };
type GisClient = { requestAccessToken: (overrides?: { prompt?: string }) => void };

async function getWebToken(clientId: string): Promise<string> {
  if (webToken && webToken.expiresAt > Date.now() + 60_000) return webToken.token;
  await loadGis();
  const w = window as unknown as {
    google?: { accounts?: { oauth2?: { initTokenClient: (cfg: unknown) => GisClient } } };
  };
  const oauth2 = w.google?.accounts?.oauth2;
  if (!oauth2) throw new Error("Вход Google не загрузился. Проверьте интернет и попробуйте снова.");
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (resp: GisResponse) => {
        if (resp && resp.access_token) {
          webToken = {
            token: resp.access_token,
            expiresAt: Date.now() + (Number(resp.expires_in) || 3600) * 1000,
          };
          resolve(resp.access_token);
        } else {
          const detail = resp?.error_description || resp?.error || "нет доступа";
          reject(new Error(`Не удалось войти в Google: ${detail}.`));
        }
      },
      error_callback: (err: { type?: string; message?: string }) => {
        const detail = err?.message || err?.type || "";
        if (err?.type === "popup_closed") reject(new Error("Вход в Google отменён: окно закрыто."));
        else if (detail === "origin_mismatch" || err?.type === "origin_mismatch") {
          reject(new Error("ID клиента Google не подходит для этого сайта: добавьте адрес сайта в разрешённые источники."));
        } else reject(new Error(`Вход в Google не выполнен${detail ? `: ${detail}` : ""}.`));
      },
    });
    try {
      client.requestAccessToken({ prompt: "" });
    } catch (e) {
      reject(new Error(`Ошибка входа Google: ${e instanceof Error ? e.message : String(e)}`));
    }
  });
}

async function exchangeToken(body: URLSearchParams): Promise<{ access_token?: string; refresh_token?: string; error?: string; error_description?: string }> {
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch {
    throw new Error("Нет связи с Google. Проверьте интернет и попробуйте снова.");
  }
  try {
    return (await res.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  } catch {
    throw new Error(`Google вернул непонятный ответ (${res.status}).`);
  }
}

async function getAndroidToken(clientId: string): Promise<string> {
  if (tauriToken && tauriToken.clientId === clientId && tauriToken.expiresAt > Date.now() + 60_000) {
    return tauriToken.token;
  }
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (refresh) {
    const data = await exchangeToken(
      new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId })
    );
    if (data.access_token) {
      tauriToken = { token: data.access_token, expiresAt: Date.now() + 3500 * 1000, clientId };
      return data.access_token;
    }
    // Обновление не удалось — попробуем войти заново через браузер.
    localStorage.removeItem(REFRESH_KEY);
  }

  const { invoke } = await import("@tauri-apps/api/core");
  let redirect: { code: string; verifier: string; redirectUri: string };
  try {
    redirect = await invoke<{ code: string; verifier: string; redirectUri: string }>("google_oauth_browser", {
      clientId,
    });
  } catch (e) {
    const text = e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
    throw new Error(`Вход в Google не выполнен: ${text}`);
  }

  const data = await exchangeToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: redirect.code,
      client_id: clientId,
      code_verifier: redirect.verifier,
      redirect_uri: redirect.redirectUri,
    })
  );
  if (!data.access_token) {
    const detail = data.error_description || data.error || "нет доступа";
    throw new Error(`Google не выдал доступ: ${detail}.`);
  }
  if (data.refresh_token) {
    try {
      localStorage.setItem(REFRESH_KEY, data.refresh_token);
    } catch {
      // ignore
    }
  }
  tauriToken = { token: data.access_token, expiresAt: Date.now() + 3500 * 1000, clientId };
  return data.access_token;
}

async function getToken(): Promise<string> {
  const clientId = requireClientId();
  ensureOnline();
  return isTauri() ? getAndroidToken(clientId) : getWebToken(clientId);
}

/* ===================== Google Диск ===================== */

async function driveFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Нет связи с Google Диском. Проверьте интернет и попробуйте снова.");
  }
  if (!res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { error?: { message?: string } };
      detail = j?.error?.message ?? "";
    } catch {
      // ignore
    }
    if (res.status === 401) {
      webToken = null;
      tauriToken = null;
      throw new Error("Доступ к Google истёк. Нажмите кнопку ещё раз.");
    }
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        "Google Диск не принял запрос. Проверьте, что в проекте Google Cloud включена «Google Drive API» и данные о приложении верны." +
          (detail ? ` (${detail})` : "")
      );
    }
    throw new Error(`Google Диск ответил ошибкой${detail ? `: ${detail}` : ` (${res.status})`}.`);
  }
  return res;
}

type DriveFile = { id: string; name?: string; modifiedTime?: string };

async function findBackupFile(token: string): Promise<DriveFile | null> {
  const params = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${BACKUP_NAME}' and trashed=false`,
    fields: "files(id,name,modifiedTime)",
  });
  const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files?${params.toString()}`);
  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

async function uploadBackup(token: string, text: string): Promise<void> {
  const existing = await findBackupFile(token);
  const boundary = `pm${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const metadata = existing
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
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;
  await driveFetch(token, url, {
    method: existing ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** Сохранить копию всех данных в Google Диск. */
export async function saveToGoogleDrive(): Promise<Backup> {
  const token = await getToken();
  const backup = makeBackup();
  await uploadBackup(token, JSON.stringify(backup));
  try {
    localStorage.setItem(LAST_KEY, backup.savedAt);
  } catch {
    // ignore
  }
  return backup;
}

/** Скачать последнюю копию из Google Диска. Возвращает null, если копии ещё нет. */
export async function loadFromGoogleDrive(): Promise<Backup | null> {
  const token = await getToken();
  const file = await findBackupFile(token);
  if (!file) return null;
  const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`);
  return parseBackup(await res.text());
}
