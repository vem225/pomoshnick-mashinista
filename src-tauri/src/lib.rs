use base64::Engine;
use rand::RngCore;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

const SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct OAuthRedirect {
    code: String,
    verifier: String,
    redirect_uri: String,
}

fn b64url(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn percent_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = |b: u8| -> Option<u8> {
                match b {
                    b'0'..=b'9' => Some(b - b'0'),
                    b'a'..=b'f' => Some(b - b'a' + 10),
                    b'A'..=b'F' => Some(b - b'A' + 10),
                    _ => None,
                }
            };
            match (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                (Some(hi), Some(lo)) => {
                    out.push((hi << 4) | lo);
                    i += 3;
                }
                _ => {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn respond(stream: &mut TcpStream, html: &str) {
    let resp = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        html.len(),
        html
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn page(title: &str, text: &str) -> String {
    format!(
        "<!doctype html><meta charset=\"utf-8\"><title>Помощник машиниста</title><body style=\"font-family:sans-serif;padding:24px\"><h3>{title}</h3><p>{text}</p>"
    )
}

/// Вход в Google через системный браузер: приложение слушает 127.0.0.1, браузер возвращает код на этот адрес.
#[tauri::command]
async fn google_oauth_browser(app: tauri::AppHandle, client_id: String) -> Result<OAuthRedirect, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Не удалось открыть локальный порт: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Не удалось определить локальный порт: {e}"))?
            .port();
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Ошибка локального порта: {e}"))?;
        let redirect_uri = format!("http://127.0.0.1:{port}");

        let mut seed = [0u8; 64];
        rand::rngs::OsRng.fill_bytes(&mut seed);
        let verifier = b64url(&seed);
        let challenge = b64url(&Sha256::digest(verifier.as_bytes()));
        let state = b64url(&seed[..18]);

        let url = format!(
            "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&state={}&code_challenge={}&code_challenge_method=S256&access_type=offline&prompt=consent",
            percent_encode(client_id.trim()),
            percent_encode(&redirect_uri),
            percent_encode(SCOPE),
            percent_encode(&state),
            percent_encode(&challenge),
        );

        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|e| format!("Не удалось открыть браузер: {e}"))?;

        let deadline = Instant::now() + Duration::from_secs(240);
        loop {
            if Instant::now() >= deadline {
                return Err("Время на вход истекло. Попробуйте ещё раз.".to_string());
            }
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let mut buf = [0u8; 8192];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let path = req
                        .lines()
                        .next()
                        .and_then(|l| l.split_whitespace().nth(1))
                        .unwrap_or("")
                        .to_string();
                    let Some((_, query)) = path.split_once('?') else {
                        respond(
                            &mut stream,
                            &page(
                                "Помощник машиниста",
                                "Здесь завершается вход в Google. Вернитесь в приложение.",
                            ),
                        );
                        continue;
                    };
                    let mut code: Option<String> = None;
                    let mut got_state: Option<String> = None;
                    let mut error: Option<String> = None;
                    for pair in query.split('&') {
                        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
                        let v = percent_decode(v);
                        match k {
                            "code" => code = Some(v),
                            "state" => got_state = Some(v),
                            "error" => error = Some(v),
                            _ => {}
                        }
                    }
                    if let Some(e) = error {
                        respond(
                            &mut stream,
                            &page("Вход не выполнен", "Можно закрыть эту вкладку и вернуться в приложение."),
                        );
                        return Err(format!("Google отклонил вход: {e}"));
                    }
                    if let Some(c) = code {
                        if got_state.as_deref() == Some(state.as_str()) {
                            respond(
                                &mut stream,
                                &page("Вход выполнен", "Можно закрыть эту вкладку и вернуться в приложение."),
                            );
                            return Ok(OAuthRedirect {
                                code: c,
                                verifier,
                                redirect_uri,
                            });
                        }
                        respond(
                            &mut stream,
                            &page("Вход не выполнен", "Можно закрыть эту вкладку и вернуться в приложение."),
                        );
                        return Err("Неверный ответ Google (state). Попробуйте ещё раз.".to_string());
                    }
                    respond(
                        &mut stream,
                        &page("Помощник машиниста", "Вернитесь в приложение и попробуйте ещё раз."),
                    );
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(80));
                }
                Err(e) => return Err(format!("Ошибка локального порта: {e}")),
            }
        }
    })
    .await
    .map_err(|e| format!("Ошибка входа: {e}"))?
}

/// Файл с незавершённой попыткой входа (номер устройства и время).
fn pending_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Не удалось найти папку данных: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку данных: {e}"))?;
    Ok(dir.join("pending_signin.json"))
}

#[tauri::command]
fn set_pending_signin(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let path = pending_path(&app)?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, data.as_bytes()).map_err(|e| format!("Не удалось сохранить вход: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("Не удалось сохранить вход: {e}"))?;
    Ok(())
}

#[tauri::command]
fn get_pending_signin(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = pending_path(&app)?;
    match std::fs::read_to_string(&path) {
        Ok(text) if !text.trim().is_empty() => Ok(Some(text)),
        Ok(_) => Ok(None),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Не удалось прочитать вход: {e}")),
    }
}

#[tauri::command]
fn clear_pending_signin(app: tauri::AppHandle) -> Result<(), String> {
    let path = pending_path(&app)?;
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Не удалось удалить вход: {e}")),
    }
}

/// Открыть внешнюю ссылку (например, на релиз GitHub) в системном браузере.
#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let url = url.trim();
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Недопустимая ссылка".to_string());
    }
    app.opener()
        .open_url(url.to_string(), None::<&str>)
        .map_err(|e| format!("Не удалось открыть браузер: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            google_oauth_browser,
            open_external_url,
            set_pending_signin,
            get_pending_signin,
            clear_pending_signin
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска приложения «Помощник машиниста»");
}
