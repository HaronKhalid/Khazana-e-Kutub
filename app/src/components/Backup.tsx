/** "Backup download" and "Restore backup". */
import { useState } from "preact/hooks";
import { BackupError, makeBackup, MAX_BYTES, restoreBackup } from "../lib/backup";
import { applyUiLang, uiLang } from "../lib/i18n";
import { applyTheme, loadSettings } from "../lib/settings";
import { offlineTranslator, strings } from "../lib/strings/offline";

export function Backup() {
  const t = offlineTranslator(uiLang());
  const [message, setMessage] = useState<keyof typeof strings | null>(null);
  const [changed, setChanged] = useState(false);

  const download = async () => {
    setMessage(null);
    try {
      const data = await makeBackup();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `khazana-backup-${new Date(data.createdAt).toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      console.error(error);
      setMessage("backupFailed");
    }
  };

  const restore = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setMessage(null);
    setChanged(false);
    try {
      if (file.size > MAX_BYTES) throw new BackupError("bad", "file is too large");
      const added = await restoreBackup(await file.text());
      applyTheme(loadSettings().theme);
      applyUiLang(uiLang());
      setMessage(added.positions || added.bookmarks ? "restored" : "nothingNew");
      setChanged(true);
    } catch (error) {
      console.error(error);
      setMessage(error instanceof BackupError ? (error.code === "newer" ? "newerFile" : "badFile") : "restoreFailed");
    }
  };

  return (
    <section class="backup" aria-labelledby="backup-title">
      <h2 id="backup-title">{t("backupTitle")}</h2>
      <p class="note">{t("backupAbout")}</p>
      <div class="backup-actions">
        <button type="button" class="pill" onClick={() => void download()}>{t("download")}</button>
        <label class="button pill">
          {t("restore")}
          <input
            type="file"
            class="visually-hidden"
            accept="application/json,.json"
            onChange={(e) => void restore(e.currentTarget)}
          />
        </label>
      </div>
      <p class="backup-status" role="status">
        {message && t(message)}
      </p>
      {changed && (
        <button type="button" class="pill" onClick={() => location.reload()}>{t("showChanges")}</button>
      )}
    </section>
  );
}
