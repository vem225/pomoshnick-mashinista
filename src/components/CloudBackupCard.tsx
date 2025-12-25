import { useState } from "react";
import {
  applyBackup,
  formatSaved,
  getClientId,
  getLastBackup,
  isTauri,
  loadFromGoogleDrive,
  saveToGoogleDrive,
  setClientId,
  summarizeBackup,
  type Backup,
  type BackupInfo,
} from "../lib/cloud";

type Msg = { kind: "ok" | "err"; text: string };

function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Не получилось. Попробуйте ещё раз.";
}

export default function CloudBackupCard() {
  const tauri = isTauri();
  const [clientId, setClientIdState] = useState(() => getClientId());
  const [busy, setBusy] = useState<"" | "save" | "load" | "restore">("");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [pending, setPending] = useState<{ backup: Backup; info: BackupInfo } | null>(null);
  const [lastSaved, setLastSaved] = useState(() => getLastBackup());

  const onSave = async () => {
    if (busy) return;
    setBusy("save");
    setMsg(null);
    setPending(null);
    try {
      const b = await saveToGoogleDrive();
      setLastSaved(b.savedAt);
      const info = summarizeBackup(b);
      setMsg({
        kind: "ok",
        text: `Сохранено в Google Диск: ${formatSaved(b.savedAt)}. Поездок: ${info.trips}, заметок: ${info.notes}.`,
      });
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const onLoad = async () => {
    if (busy) return;
    setBusy("load");
    setMsg(null);
    setPending(null);
    try {
      const b = await loadFromGoogleDrive();
      if (!b) {
        setMsg({ kind: "err", text: "В Google Диске пока нет копии. Сначала нажмите «Сохранить в Google Диск»." });
        return;
      }
      setPending({ backup: b, info: summarizeBackup(b) });
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const onConfirmRestore = () => {
    if (!pending || busy) return;
    setBusy("restore");
    try {
      applyBackup(pending.backup);
      window.location.reload();
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
      setBusy("");
    }
  };

  return (
    <div className="card form">
      <h3>Резервная копия (Google Диск)</h3>
      <p className="hint">
        Копия всех данных приложения сохраняется в личную папку на вашем Google Диске. По ней данные можно перенести
        на другое устройство. Интернет нужен только для сохранения и восстановления.
      </p>

      <div className="row">
        <span className="muted">Последнее сохранение с этого устройства</span>
        <span>{lastSaved ? formatSaved(lastSaved) : "ещё не было"}</span>
      </div>

      <label className="field">
        <span className="field-label">
          {tauri
            ? "ID клиента Google (тип «Приложение для компьютера»)"
            : "ID клиента Google (тип «Веб-приложение»)"}
        </span>
        <input
          value={clientId}
          onChange={(e) => {
            setClientIdState(e.target.value);
            setClientId(e.target.value);
          }}
          placeholder="…apps.googleusercontent.com"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
        />
      </label>
      <p className="hint">
        Где взять ID: откройте console.cloud.google.com, включите «Google Drive API», затем в разделе «Credentials»
        создайте OAuth-клиент{" "}
        {tauri
          ? "типа «Приложение для компьютера»"
          : "типа «Веб-приложение» и добавьте адрес этого сайта в «Authorized JavaScript origins»"}
        , скопируйте ID и вставьте сюда. В настройках согласия (OAuth consent screen) добавьте свой аккаунт Google в
        тестовые пользователи.{" "}
        {tauri
          ? "При первом сохранении откроется браузер для входа в Google."
          : "При первом сохранении откроется окно входа в Google."}
      </p>

      {pending ? (
        <div className="cloud-confirm">
          <p>
            В копии от {pending.info.savedAtText}: поездок — {pending.info.trips}, заметок — {pending.info.notes}.
            Восстановление заменит все текущие данные на этом устройстве.
          </p>
          <div className="row-actions">
            <button type="button" className="btn primary" onClick={onConfirmRestore} disabled={busy !== ""}>
              {busy === "restore" ? "Восстанавливаю…" : "Восстановить"}
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setPending(null)}
              disabled={busy !== ""}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <div className="row-actions">
          <button type="button" className="btn primary" onClick={onSave} disabled={busy !== ""}>
            {busy === "save" ? "Сохраняю…" : "Сохранить в Google Диск"}
          </button>
          <button type="button" className="btn secondary" onClick={onLoad} disabled={busy !== ""}>
            {busy === "load" ? "Проверяю…" : "Восстановить из Google Диска"}
          </button>
        </div>
      )}

      {msg && (
        <p className={`cloud-msg ${msg.kind === "ok" ? "ok" : "err"}`} role={msg.kind === "err" ? "alert" : "status"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
