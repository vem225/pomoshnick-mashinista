/**
 * Проверка обновлений через GitHub Releases.
 *
 * Приложение смотрит последний релиз в репозитории и сравнивает его версию со своей.
 * Если версия новее — показывает уведомление со ссылкой на скачивание APK.
 *
 * Ссылка на скачивание ведёт на сайт приложения: он сразу перенаправляет на прямой адрес
 * файла (release-assets.githubusercontent.com). Так на телефоне скачивание не зависит
 * от страницы GitHub. Если api.github.com не ответил (лимит запросов, сбой сети),
 * версия запрашивается через тот же сайт.
 */

import { loadData, saveData } from "./storage";
import { isTauri } from "./cloud";

export const REPO = "vem225/pomoshnick-mashinista";
export const SITE_URL = "https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site";
/** Прямая ссылка на APK последней версии (перенаправление сайта на release-assets). */
export const DOWNLOAD_URL = `${SITE_URL}/update/download`;
const LATEST_URL = `${SITE_URL}/update/latest`;

/** Ссылка на скачивание: сайт перенаправляет на прямой адрес файла (release-assets). */
export function directDownloadUrl(tag: string, assetUrl?: string): string {
  const q = new URLSearchParams();
  if (tag) q.set("tag", tag);
  if (assetUrl) q.set("u", assetUrl);
  const s = q.toString();
  return s ? `${DOWNLOAD_URL}?${s}` : DOWNLOAD_URL;
}

export const APP_VERSION: string = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.1.0";

const KEY = "update-tracking";

export type UpdatePrefs = { tracking: boolean };

export function loadUpdatePrefs(): UpdatePrefs {
  const stored = loadData<unknown>(KEY, {});
  const raw = (stored && typeof stored === "object" ? stored : {}) as Partial<UpdatePrefs>;
  return { tracking: raw.tracking !== false };
}

export function saveUpdatePrefs(prefs: UpdatePrefs): void {
  saveData(KEY, prefs);
}

export type UpdateInfo = {
  version: string;
  url: string;
  notes: string;
  prerelease: boolean;
};

export type CheckResult =
  | { status: "update"; info: UpdateInfo }
  | { status: "latest" }
  | { status: "none" }
  | { status: "error"; message: string };

type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name?: string; browser_download_url?: string }[];
};

function parseVersion(v: string): number[] {
  const clean = v.trim().replace(/^v/i, "").split(/[+\-]/)[0];
  return clean.split(".").map((n) => Number(n) || 0);
}

export function isNewer(remote: string, local: string): boolean {
  const a = parseVersion(remote);
  const b = parseVersion(local);
  for (let i = 0; i < Math.max(a.length, b.length, 3); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** Проверка напрямую через api.github.com. */
async function checkGithub(): Promise<CheckResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, {
      headers: { Accept: "application/vnd.github+json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch {
    return { status: "error", message: "Не удалось связаться с GitHub. Проверьте интернет." };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) return { status: "none" };
  if (!res.ok) return { status: "error", message: `GitHub ответил ошибкой (${res.status}).` };
  let list: GitHubRelease[];
  try {
    const raw: unknown = await res.json();
    list = Array.isArray(raw) ? (raw as GitHubRelease[]) : [];
  } catch {
    return { status: "error", message: "GitHub вернул непонятный ответ." };
  }
  const data = list.find((r) => r && r.draft !== true);
  if (!data) return { status: "none" };
  const version = (data.tag_name ?? "").replace(/^v/i, "").trim();
  if (!version) return { status: "error", message: "В последнем релизе не указана версия." };
  if (!isNewer(version, APP_VERSION)) return { status: "latest" };
  const apk = (data.assets ?? []).find((a) => a.name && a.name.toLowerCase().endsWith(".apk"));
  const tag = (data.tag_name ?? `v${version}`).trim();
  return {
    status: "update",
    info: {
      version,
      url: directDownloadUrl(tag, apk?.browser_download_url),
      notes: (data.body ?? "").trim(),
      prerelease: data.prerelease === true,
    },
  };
}

type SiteLatest = { version?: string; tag?: string; notes?: string; prerelease?: boolean };

/** Запасная проверка через сайт приложения (он сам спрашивает релизы GitHub). */
async function checkSite(): Promise<CheckResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  let res: Response;
  try {
    res = await fetch(LATEST_URL, {
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch {
    return { status: "error", message: "Не удалось проверить обновления. Проверьте интернет." };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) return { status: "none" };
  if (!res.ok) return { status: "error", message: `Сайт приложения ответил ошибкой (${res.status}).` };
  let data: SiteLatest;
  try {
    const raw: unknown = await res.json();
    data = raw && typeof raw === "object" ? (raw as SiteLatest) : {};
  } catch {
    return { status: "error", message: "Сайт приложения вернул непонятный ответ." };
  }
  const version = String(data.version ?? "").replace(/^v/i, "").trim();
  if (!version) return { status: "error", message: "В последнем релизе не указана версия." };
  if (!isNewer(version, APP_VERSION)) return { status: "latest" };
  const tag = String(data.tag ?? `v${version}`).trim();
  return {
    status: "update",
    info: {
      version,
      url: directDownloadUrl(tag),
      notes: String(data.notes ?? "").trim(),
      prerelease: data.prerelease === true,
    },
  };
}

/** Проверить последний релиз на GitHub. Учитывает и бета-версии (pre-release). */
export async function checkForUpdate(): Promise<CheckResult> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { status: "error", message: "Нет интернета." };
  }
  const gh = await checkGithub();
  if (gh.status !== "error") return gh;
  const site = await checkSite();
  return site.status === "error" ? gh : site;
}

/** Открыть ссылку в браузере. В приложении Android — через системный браузер. */
export async function openExternal(url: string): Promise<void> {
  try {
    if (isTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("open_external_url", { url });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  } catch {
    // Ссылка не открылась — приложение продолжает работать.
  }
}
