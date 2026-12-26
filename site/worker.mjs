/**
 * Сайт приложения и раздача обновлений.
 *
 * Сам APK и сведения о версии лежат рядом с сайтом (dist/update): так скачивание
 * не зависит от GitHub и страницы релиза, а ссылка работает сразу.
 *
 * /update/latest    — сведения о последней версии: { version, tag, notes, prerelease }.
 * /update/download  — отдаёт APK последней версии (файл pomoshnik-mashinista.apk).
 *
 * Если файлов обновления рядом с сайтом нет, используется лента релизов GitHub.
 */

const REPO = "vem225/pomoshnick-mashinista";
const GH = `https://github.com/${REPO}`;
const UA = "pomoshnik-mashinista-site";
const META_PATH = "/update/latest.json";
const ASSET_PATH = "/update/pomoshnik-mashinista.apk";

let tagCache = { at: 0, tag: "" };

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

async function assetFetch(request, env, path) {
  const target = new URL(path, request.url).toString();
  return env.ASSETS.fetch(new Request(target, { method: "GET" }));
}

/** Сведения о версии из файла рядом с сайтом. */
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

/** Запасной вариант: последний тег релиза из ленты GitHub (включая бета-версии). */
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
    if (url.pathname === "/update/latest") return handleLatest(request, env);
    if (url.pathname === "/update/download") return handleDownload(request, env);
    return env.ASSETS.fetch(request);
  },
};
