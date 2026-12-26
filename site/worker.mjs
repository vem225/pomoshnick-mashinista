/**
 * Сайт приложения и помощник для обновлений.
 *
 * /update/latest    — сведения о последнем релизе (лента релизов GitHub, без API).
 * /update/download  — перенаправление сразу на прямой адрес APK
 *                     (release-assets.githubusercontent.com), минуя страницу GitHub.
 *                     Параметры: tag — тег релиза, u — ссылка на файл из GitHub API.
 *
 * GitHub ограничивает частые запросы с общих адресов, поэтому ответы кэшируются,
 * а запросы повторяются при ошибке 403/429.
 */

const REPO = "vem225/pomoshnick-mashinista";
const GH = `https://github.com/${REPO}`;
const DOWNLOAD_PREFIX = `${GH}/releases/download/`;
const UA = "pomoshnik-mashinista-site";

let tagCache = { at: 0, tag: "" };
let linkCache = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function redirect(location) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function cancelBody(res) {
  try {
    if (res && res.body) await res.body.cancel();
  } catch {
    // ignore
  }
}

/* ===== Общий кэш между запросами (Cache API), если доступен ===== */

async function cacheGet(key) {
  try {
    if (typeof caches === "undefined" || !caches.default) return "";
    const hit = await caches.default.match(new Request(`https://cache.local/${key}`));
    return hit ? await hit.text() : "";
  } catch {
    return "";
  }
}

async function cachePut(key, value, ttlSec) {
  try {
    if (typeof caches === "undefined" || !caches.default) return;
    await caches.default.put(
      new Request(`https://cache.local/${key}`),
      new Response(value, { headers: { "Cache-Control": `max-age=${ttlSec}`, "Content-Type": "text/plain" } })
    );
  } catch {
    // ignore
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Запрос к GitHub с повторами при ограничении частоты. */
async function ghFetch(url, headers) {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(300 * attempt);
    const res = await fetch(url, { ...headers, redirect: "manual" });
    if (res.status === 403 || res.status === 429 || res.status >= 500) {
      lastStatus = res.status;
      await cancelBody(res);
      continue;
    }
    return res;
  }
  throw new Error(`GitHub ответил ошибкой (${lastStatus || 502})`);
}

/** Последний тег релиза из ленты releases.atom (включая бета-версии). */
async function latestTag() {
  const now = Date.now();
  if (tagCache.tag && now - tagCache.at < 5 * 60 * 1000) return tagCache.tag;
  const shared = await cacheGet("tag-latest");
  if (shared) {
    tagCache = { at: now, tag: shared };
    return shared;
  }
  const res = await ghFetch(`${GH}/releases.atom`, {
    headers: { "User-Agent": UA, Accept: "application/atom+xml" },
  });
  if (!res.ok) {
    await cancelBody(res);
    throw new Error(`GitHub ответил ошибкой (${res.status})`);
  }
  const text = await res.text();
  const entry = text.match(/<entry>([\s\S]*?)<\/entry>/);
  const m = entry && entry[1].match(/releases\/tag\/([^"<\s]+)/);
  if (!m) throw new Error("В ленте релизов нет тегов.");
  const tag = decodeURIComponent(m[1]).trim();
  tagCache = { at: now, tag };
  await cachePut("tag-latest", tag, 600);
  return tag;
}

async function handleLatest() {
  try {
    const tag = await latestTag();
    const version = tag.replace(/^v/i, "");
    return json({
      version,
      tag,
      notes: "",
      prerelease: version.includes("-"),
    });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 502);
  }
}

function safeTag(raw) {
  const tag = String(raw || "").trim();
  return /^[A-Za-z0-9._-]{1,80}$/.test(tag) ? tag : "";
}

/** Найти ссылку на APK в списке файлов релиза (страница expanded_assets). */
async function findApkUrl(tag) {
  const res = await ghFetch(`${GH}/releases/expanded_assets/${encodeURIComponent(tag)}`, {
    headers: { "User-Agent": UA, Accept: "text/html" },
  });
  if (!res.ok) {
    await cancelBody(res);
    return "";
  }
  const html = await res.text();
  const m = html.match(/href="(\/vem225\/pomoshnick-mashinista\/releases\/download\/[^"]+\.apk)"/i);
  return m ? `https://github.com${m[1]}` : "";
}

/** Получить прямой (подписанный) адрес файла: GitHub отвечает 302 на release-assets. */
async function directAssetUrl(tag, sourceUrl) {
  const mem = linkCache.get(tag);
  if (mem && Date.now() - mem.at < 25 * 60 * 1000) return mem.url;
  const shared = await cacheGet(`link:${tag}`);
  if (shared && /^https:\/\//i.test(shared)) {
    linkCache.set(tag, { at: Date.now(), url: shared });
    return shared;
  }
  const url = sourceUrl.startsWith(DOWNLOAD_PREFIX) ? sourceUrl : await findApkUrl(tag);
  if (!url) return "";
  const first = await ghFetch(url, { headers: { "User-Agent": UA } });
  const location = first.headers.get("location") || "";
  await cancelBody(first);
  if (/^https:\/\//i.test(location)) {
    linkCache.set(tag, { at: Date.now(), url: location });
    await cachePut(`link:${tag}`, location, 25 * 60);
    return location;
  }
  return "";
}

async function handleDownload(request) {
  try {
    const params = new URL(request.url).searchParams;
    const fromQuery = params.get("u") || "";
    const tag = safeTag(params.get("tag")) || (await latestTag());
    const source =
      fromQuery.startsWith(DOWNLOAD_PREFIX) && /\.apk(\?|$)/i.test(fromQuery) ? fromQuery : "";
    if (tag) {
      const direct = await directAssetUrl(tag, source);
      if (direct) return redirect(direct);
      const fallback = source || (await findApkUrl(tag));
      if (fallback) return redirect(fallback);
    }
  } catch {
    // Ниже — запасная ссылка на список релизов.
  }
  return redirect(`${GH}/releases`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/update/latest") return handleLatest();
    if (url.pathname === "/update/download") return handleDownload(request);
    return env.ASSETS.fetch(request);
  },
};
