/**
 * Сайт приложения, вход через Google и раздача обновлений.
 *
 * Вход через Google (без ID клиентов в приложении):
 *   /oauth/start?device=...    — перенаправляет на страницу входа Google.
 *   /oauth/callback            — принимает ответ Google, меняет код на токены.
 *   /oauth/poll?device=...     — приложение забирает готовый вход (refresh token).
 *   /oauth/refresh             — обновляет короткий токен доступа для Google Диска.
 *   Токены и Client secret хранятся только на сервере (переменные GOOGLE_CLIENT_ID,
 *   GOOGLE_CLIENT_SECRET), в приложение попадает только refresh token.
 *
 * Обновления:
 *   /update/latest    — сведения о последней версии: { version, tag, notes, prerelease }.
 *   /update/download  — отдаёт APK последней версии.
 */

const REPO = "vem225/pomoshnick-mashinista";
const GH = `https://github.com/${REPO}`;
const UA = "pomoshnik-mashinista-site";
const META_PATH = "/update/latest.json";
const ASSET_PATH = "/update/pomoshnik-mashinista.apk";

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_SCOPES = "openid email profile https://www.googleapis.com/auth/drive.appdata";
const OAUTH_TTL_MS = 10 * 60 * 1000;

let tagCache = { at: 0, tag: "" };

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders,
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

function htmlPage(title, text, status = 200, backPath = "") {
  const backScript = backPath
    ? `setTimeout(function(){location.replace(${JSON.stringify(backPath)})},900)`
    : `setTimeout(function(){try{window.close()}catch(e){}},1200)`;
  const html =
    `<!doctype html><html lang="ru"><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Помощник машиниста</title>` +
    `<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#12161c;color:#f2f4f8;font-family:system-ui,sans-serif;padding:24px;box-sizing:border-box">` +
    `<div style="max-width:420px;text-align:center"><h2 style="margin:0 0 12px">${title}</h2>` +
    `<p style="margin:0;line-height:1.5;color:#c9d1dc">${text}</p>` +
    (backPath ? `<p style="margin:16px 0 0"><a href="${backPath}" style="color:#8ab4f8">Вернуться в приложение</a></p>` : "") +
    `</div>` +
    `<script>${backScript}</script></body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function cancelBody(res) {
  try {
    if (res && res.body) await res.body.cancel();
  } catch {
    // ignore
  }
}

/* ===================== Вход через Google ===================== */

function deviceOk(device) {
  return typeof device === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(device);
}

function oauthKey(device) {
  return `oauth/${device}`;
}

async function oauthStore(env, device, value) {
  if (!env.FILES) throw new Error("Хранилище входа недоступно.");
  await env.FILES.put(oauthKey(device), JSON.stringify({ ...value, at: Date.now() }));
}

async function oauthLoad(env, device) {
  if (!env.FILES) return null;
  const obj = await env.FILES.get(oauthKey(device));
  if (!obj) return null;
  let raw = "";
  try {
    if (typeof obj === "string") raw = obj;
    else if (typeof obj.text === "function") raw = await obj.text();
    else if (typeof obj.body !== "undefined") raw = await new Response(obj.body).text();
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function oauthRemove(env, device) {
  try {
    if (env.FILES) await env.FILES.delete(oauthKey(device));
  } catch {
    // ignore
  }
}

function decodeJwt(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function googleConfigured(env) {
  return typeof env.GOOGLE_CLIENT_ID === "string" && env.GOOGLE_CLIENT_ID.trim() !== "" &&
    typeof env.GOOGLE_CLIENT_SECRET === "string" && env.GOOGLE_CLIENT_SECRET.trim() !== "";
}

function redirectUri(request) {
  return `${new URL(request.url).origin}/oauth/callback`;
}

async function handleOAuthStart(request, env) {
  if (!googleConfigured(env)) {
    return htmlPage(
      "Вход пока не настроен",
      "Владельцу приложения нужно добавить ключи Google в настройках сайта.",
      503
    );
  }
  const device = new URL(request.url).searchParams.get("device") || "";
  if (!deviceOk(device)) return htmlPage("Ссылка не подходит", "Откройте вход заново из приложения.", 400);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri: redirectUri(request),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    state: device,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
  });
  return redirect(`${GOOGLE_AUTH}?${params.toString()}`);
}

async function handleOAuthCallback(request, env) {
  const url = new URL(request.url);
  const device = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const error = url.searchParams.get("error") || "";
  if (!deviceOk(device)) return htmlPage("Ссылка не подходит", "Откройте вход заново из приложения.", 400);
  const backPath = device.startsWith("web") ? "/app" : "";
  if (error) {
    await oauthStore(env, device, { error: "Вход через Google отменён." }).catch(() => {});
    return htmlPage("Вход не выполнен", "Вход отменён. Вернитесь в приложение и попробуйте снова.", 200, backPath);
  }
  if (!code) {
    await oauthStore(env, device, { error: "Google не передал код входа." }).catch(() => {});
    return htmlPage("Вход не выполнен", "Вернитесь в приложение и попробуйте снова.", 400, backPath);
  }
  if (!googleConfigured(env)) {
    await oauthStore(env, device, { error: "Вход через Google не настроен на сайте." }).catch(() => {});
    return htmlPage("Вход не выполнен", "Вход пока не настроен. Вернитесь в приложение.", 503, backPath);
  }
  try {
    const body = new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID.trim(),
      client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
      redirect_uri: redirectUri(request),
      grant_type: "authorization_code",
    });
    const res = await fetch(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    if (!res.ok || !data.refresh_token) {
      const reason = res.ok ? "Google не выдал долгий доступ." : `Google ответил ошибкой (${res.status}).`;
      await oauthStore(env, device, { error: reason }).catch(() => {});
      return htmlPage("Вход не выполнен", "Вернитесь в приложение и попробуйте снова.", 400, backPath);
    }
    const info = decodeJwt(data.id_token) || {};
    const account = {
      email: typeof info.email === "string" ? info.email : "",
      name: typeof info.name === "string" ? info.name : "",
    };
    await oauthStore(env, device, { refreshToken: data.refresh_token, account });
    return htmlPage(
      "Вход выполнен",
      backPath ? "Возвращаюсь в приложение…" : "Можно закрыть эту вкладку и вернуться в приложение.",
      200,
      backPath
    );
  } catch {
    await oauthStore(env, device, { error: "Не удалось связаться с Google. Попробуйте снова." }).catch(() => {});
    return htmlPage("Вход не выполнен", "Нет связи с Google. Вернитесь в приложение и попробуйте снова.", 502, backPath);
  }
}

async function handleOAuthPoll(request, env) {
  const device = new URL(request.url).searchParams.get("device") || "";
  if (!deviceOk(device)) return json({ status: "error", message: "Неверный запрос входа." }, 400);
  try {
    const data = await oauthLoad(env, device);
    if (!data) return json({ status: "pending" });
    if (typeof data.at === "number" && Date.now() - data.at > OAUTH_TTL_MS) {
      await oauthRemove(env, device);
      return json({ status: "error", message: "Время на вход истекло. Попробуйте снова." });
    }
    if (data.error) {
      await oauthRemove(env, device);
      return json({ status: "error", message: String(data.error) });
    }
    if (!data.refreshToken) {
      await oauthRemove(env, device);
      return json({ status: "error", message: "Google не выдал доступ. Попробуйте снова." });
    }
    await oauthRemove(env, device);
    return json({
      status: "ok",
      refreshToken: String(data.refreshToken),
      account: {
        email: typeof data.account?.email === "string" ? data.account.email : "",
        name: typeof data.account?.name === "string" ? data.account.name : "",
      },
    });
  } catch {
    return json({ status: "error", message: "Не удалось завершить вход. Попробуйте снова." }, 502);
  }
}

async function handleOAuthRefresh(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!googleConfigured(env)) return json({ error: "not_configured", message: "Вход через Google не настроен." }, 503);
  let refreshToken = "";
  try {
    const text = await request.text();
    if ((request.headers.get("content-type") || "").includes("application/json")) {
      refreshToken = String(JSON.parse(text)?.refreshToken ?? "");
    } else {
      refreshToken = new URLSearchParams(text).get("refresh_token") || "";
    }
  } catch {
    refreshToken = "";
  }
  if (!refreshToken) return json({ error: "invalid_request", message: "Нет токена входа." }, 400);
  try {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CLIENT_ID.trim(),
      client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
    });
    const res = await fetch(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    if (!res.ok || !data.access_token) {
      const code = String(data.error || (res.status === 400 ? "invalid_grant" : "refresh_failed"));
      return json(
        { error: code, message: typeof data.error_description === "string" ? data.error_description : "" },
        res.status === 400 ? 400 : 502
      );
    }
    return json({
      accessToken: String(data.access_token),
      expiresIn: Math.max(60, Number(data.expires_in) || 3600),
    });
  } catch {
    return json({ error: "network", message: "Нет связи с Google." }, 502);
  }
}

/* ===================== Обновления ===================== */

async function assetFetch(request, env, path) {
  const target = new URL(path, request.url).toString();
  return env.ASSETS.fetch(new Request(target, { method: "GET" }));
}

async function readMeta(request, env) {
  try {
    const res = await assetFetch(request, env, META_PATH);
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

async function latestTag() {
  const now = Date.now();
  if (tagCache.tag && now - tagCache.at < 5 * 60 * 1000) return tagCache.tag;
  const res = await fetch(`${GH}/releases.atom`, {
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
  return tag;
}

async function handleLatest(request, env) {
  const meta = await readMeta(request, env);
  if (meta && typeof meta.version === "string" && meta.version) {
    const tag = typeof meta.tag === "string" && meta.tag ? meta.tag : `v${meta.version}`;
    return json({
      version: meta.version,
      tag,
      notes: typeof meta.notes === "string" ? meta.notes : "",
      prerelease: meta.prerelease === true || meta.version.includes("-"),
    });
  }
  try {
    const tag = await latestTag();
    const version = tag.replace(/^v/i, "");
    return json({ version, tag, notes: "", prerelease: version.includes("-") });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 502);
  }
}

async function handleDownload(request, env) {
  const meta = await readMeta(request, env);
  const name =
    meta && typeof meta.apk === "string" && /^[A-Za-z0-9._-]+\.apk$/i.test(meta.apk)
      ? meta.apk
      : "pomoshnik-mashinista.apk";
  try {
    const file = await assetFetch(request, env, ASSET_PATH);
    if (file.ok && file.body) {
      return new Response(file.body, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.android.package-archive",
          "Content-Disposition": `attachment; filename="${name}"`,
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }
    await cancelBody(file);
  } catch {
    // Ниже — запасная ссылка на список релизов.
  }
  return redirect(`${GH}/releases`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/oauth/start") return handleOAuthStart(request, env);
    if (url.pathname === "/oauth/callback") return handleOAuthCallback(request, env);
    if (url.pathname === "/oauth/poll") return handleOAuthPoll(request, env);
    if (url.pathname === "/oauth/refresh") return handleOAuthRefresh(request, env);
    if (url.pathname === "/update/latest") return handleLatest(request, env);
    if (url.pathname === "/update/download") return handleDownload(request, env);
    // Публичная страница о приложении для посетителей и проверки Google.
    if (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/home") {
      return assetFetch(request, env, "/landing.html");
    }
    // Само приложение в браузере: /app
    if (url.pathname === "/app" || url.pathname === "/app/") {
      return assetFetch(request, env, "/index.html");
    }
    return env.ASSETS.fetch(request);
  },
};
