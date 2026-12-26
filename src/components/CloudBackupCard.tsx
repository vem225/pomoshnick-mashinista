import { useEffect, useState } from "react";
import {
  downloadCloudBackup,
  findCloudBackup,
  formatSaved,
  getAccount,
  getLastBackup,
  getSignInLog,
  getSyncState,
  isSignedIn,
  restoreFromCloud,
  saveToCloud,
  signOut,
  summarizeBackup,
  updateSyncState,
  type Account,
  type Backup,
  type BackupInfo,
  type CloudFile,
  type SyncState,
} from "../lib/cloud";
import { signInAndSync } from "../lib/cloudSync";

type Msg = { kind: "ok" | "err" | "info"; text: string };

function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Не получилось. Попробуйте ещё раз.";
}

export default function CloudBackupCard() {
  const [account, setAccount] = useState<Account | null>(() => getAccount());
  const [sync, setSync] = useState<SyncState>(() => getSyncState());
  const [busy, setBusy] = useState<"" | "signin" | "save" | "load" | "restore" | "signout">("");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [pending, setPending] = useState<{ backup: Backup; info: BackupInfo; file: CloudFile } | null>(null);
  const [lastSaved, setLastSaved] = useState(() => getLastBackup());
  const [logLines, setLogLines] = useState<string[]>(() => getSignInLog());

  const refresh = () => {
    setAccount(getAccount());
    setSync(getSyncState());
    setLastSaved(getLastBackup());
    setLogLines(getSignInLog());
  };

  useEffect(() => {
    const onUpdate = () => refresh();
    window.addEventListener("pm:cloud-session", onUpdate);
    window.addEventListener("pm:cloud-log", onUpdate);
    return () => {
      window.removeEventListener("pm:cloud-session", onUpdate);
      window.removeEventListener("pm:cloud-log", onUpdate);
    };
  }, []);

  const onSignIn = async () => {
    if (busy) return;
    setBusy("signin");
    setMsg(null);
    setPending(null);
    try {
      const outcome = await signInAndSync();
      refresh();
      if (outcome === "restored") {
        setMsg({ kind: "ok", text: "Данные загружены из облака. Открываю заново…" });
        window.setTimeout(() => window.location.reload(), 700);
        return;
      }
      if (outcome === "conflict") {
        setMsg({ kind: "info", text: "Вход выполнен. Вверху выберите, какие данные оставить: из облака или свои." });
        return;
      }
      const acc = getAccount();
      setMsg({
        kind: "ok",
        text: `Вход выполнен${acc?.email ? `: ${acc.email}` : ""}. Теперь изменения сами сохраняются в Google Диск.`,
      });
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const onSignOut = () => {
    if (busy) return;
    if (!window.confirm("Выйти из Google? Данные на устройстве останутся, автоматическая синхронизация остановится.")) {
      return;
    }
    signOut();
    refresh();
    setPending(null);
    setMsg({ kind: "info", text: "Вы вышли из Google. Данные на устройстве остались." });
  };

  const onSave = async () => {
    if (busy) return;
    setBusy("save");
    setMsg(null);
    setPending(null);
    try {
      const b = await saveToCloud();
      refresh();
      const info = summarizeBackup(b);
      setMsg({
        kind: "ok",
        text: `Сохранено в Google Диск: ${formatSaved(b.savedAt)}. Поездок: ${info.trips}, заметок: ${info.notes}.`,
      });
    } catch (e) {
      refresh();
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
      const file = await findCloudBackup();
      if (!file) {
        setMsg({ kind: "info", text: "В Google Диске пока нет копии. Она появится после первого сохранения." });
        return;
      }
      const got = await downloadCloudBackup(file);
      if (!got) {
        setMsg({ kind: "info", text: "В Google Диске пока нет копии. Она появится после первого сохранения." });
        return;
      }
      setPending({ backup: got.backup, info: summarizeBackup(got.backup), file });
      refresh();
    } catch (e) {
      refresh();
      setMsg({ kind: "err", text: errText(e) });
    } finally {
      setBusy("");
    }
  };

  const onConfirmRestore = async () => {
    if (!pending || busy) return;
    setBusy("restore");
    try {
      await restoreFromCloud(pending.file);
      window.location.reload();
    } catch (e) {
      refresh();
      setMsg({ kind: "err", text: errText(e) });
      setBusy("");
    }
  };

  const signedIn = account !== null || isSignedIn();

  return (
    <div className="card form">
      <h3>Облако (Google Диск)</h3>
      <p className="hint">
        Войдите через Google — копия всех данных сама сохраняется в скрытую папку приложения на вашем Google Диске.
        На другом телефоне или после переустановки просто войдите тем же аккаунтом: данные загрузятся из облака.
        Интернет нужен только для сохранения и восстановления.
      </p>

      {!signedIn ? (
        <div className="row-actions">
          <button type="button" className="btn primary" onClick={onSignIn} disabled={busy !== ""}>
            {busy === "signin" ? "Открываю Google…" : "Войти через Google"}
          </button>
        </div>
      ) : (
        <>
          <div className="row">
            <span className="muted">Аккаунт Google</span>
            <span>{account?.email || "вход выполнен"}</span>
          </div>
          <div className="row">
            <span className="muted">Последнее сохранение в облако</span>
            <span>{lastSaved ? formatSaved(lastSaved) : "ещё не было"}</span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={sync.auto}
              onChange={(e) => {
                const next = e.target.checked;
                updateSyncState({ auto: next });
                refresh();
              }}
            />
            <span>Сохранять изменения в облако автоматически</span>
          </label>
          <p className="hint">
            {sync.auto
              ? "После каждого изменения данные через пару секунд сами уходят в облако. При открытии на другом устройстве копия подтягивается автоматически."
              : "Автосохранение выключено. Сохраняйте копию кнопкой ниже."}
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
                {busy === "save" ? "Сохраняю…" : "Сохранить сейчас"}
              </button>
              <button type="button" className="btn secondary" onClick={onLoad} disabled={busy !== ""}>
                {busy === "load" ? "Проверяю…" : "Загрузить из облака"}
              </button>
              <button type="button" className="btn secondary" onClick={onSignOut} disabled={busy !== ""}>
                Выйти
              </button>
            </div>
          )}
        </>
      )}

      {msg && (
        <p
          className={`cloud-msg ${msg.kind === "ok" ? "ok" : msg.kind === "err" ? "err" : ""}`}
          role={msg.kind === "err" ? "alert" : "status"}
        >
          {msg.text}
        </p>
      )}

      {logLines.length > 0 && (
        <details className="cloud-log">
          <summary className="muted">Журнал входа</summary>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, opacity: 0.8, margin: "8px 0 0" }}>
            {logLines.join("\n")}
          </pre>
        </details>
      )}
    </div>
  );
}
