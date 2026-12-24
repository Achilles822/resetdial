import { useState } from "react";
import type { AntigravitySidecarStatus, AppLanguage } from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";

interface AntigravitySetupModalProps {
  open: boolean;
  status: AntigravitySidecarStatus | null;
  lang: AppLanguage;
  onInstall: () => Promise<AntigravitySidecarStatus>;
  onUninstall: () => Promise<AntigravitySidecarStatus>;
  onRefresh: () => Promise<AntigravitySidecarStatus>;
  onClose: () => void;
}

export function AntigravitySetupModal({
  open,
  status,
  lang,
  onInstall,
  onUninstall,
  onRefresh,
  onClose,
}: AntigravitySetupModalProps) {
  const t = getMessages(lang);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const installed = Boolean(status?.installed);
  const synced = Boolean(status?.synced);

  const badgeStyle = synced
    ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
    : installed
      ? { background: "rgba(251,191,36,0.2)", color: "#fcd34d" }
      : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" };

  const badgeText = synced
    ? t.agyBadgeSynced
    : installed
      ? t.agyBadgePending
      : t.agyBadgeUnset;

  const handleInstall = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await onInstall();
      if (next.synced) {
        setFeedback({
          ok: true,
          text:
            lang === "zh"
              ? `安装并同步成功${next.tierName ? `（${next.tierName}）` : ""}！`
              : `Installed & synced${next.tierName ? ` (${next.tierName})` : ""}!`,
        });
        window.setTimeout(() => onClose(), 850);
      } else {
        setFeedback({
          ok: true,
          text:
            lang === "zh"
              ? "同步器已安装！请重启一次 Antigravity IDE，随后点「刷新状态」。"
              : "Sidecar installed! Restart Antigravity IDE once, then click Check Status.",
        });
      }
    } catch (err) {
      setFeedback({ ok: false, text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const next = await onRefresh();
      if (next.synced) {
        setFeedback({
          ok: true,
          text:
            lang === "zh"
              ? `已检测到实时额度${next.tierName ? `（${next.tierName}）` : ""}！`
              : `Live quota detected${next.tierName ? ` (${next.tierName})` : ""}!`,
        });
        window.setTimeout(() => onClose(), 750);
      } else {
        setFeedback({
          ok: false,
          text:
            lang === "zh"
              ? "暂未检测到同步快照，请确认 Antigravity IDE 已重启并处于运行中。"
              : "No snapshot yet — make sure Antigravity IDE has been restarted and is running.",
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUninstall = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onUninstall();
      setFeedback({
        ok: true,
        text: lang === "zh" ? "已卸载 Antigravity 同步器。" : "Antigravity sidecar uninstalled.",
      });
    } catch (err) {
      setFeedback({ ok: false, text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`dialog-backdrop ${open ? "open" : ""}`}
      aria-hidden={!open} inert={!open}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-card" role="dialog" aria-modal="true">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
            <strong style={{ fontSize: 14.5, whiteSpace: "nowrap" }}>{t.agyModalTitle}</strong>
            <span className="status-chip" style={badgeStyle}>
              {badgeText}
            </span>
          </div>
          <button type="button" className="pill-sm" onClick={onClose}>
            {t.close}
          </button>
        </div>

        <div className="step-box">
          <div className="step-head">
            <span className="step-num">1</span>
            <span>{t.agyStep1Title}</span>
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.72)" }}>
            {t.agyStep1Desc}
          </div>
          {status && !status.nodeAvailable && (
            <div style={{ fontSize: 11, color: "#fca5a5" }}>{t.agyNodeMissing}</div>
          )}
        </div>

        <div className="step-box">
          <div className="step-head">
            <span className="step-num">2</span>
            <span>{t.agyStep2Title}</span>
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.72)" }}>
            {t.agyStep2Desc}
          </div>
        </div>

        {feedback && (
          <div
            style={{
              fontSize: 11,
              color: feedback.ok ? "#6ee7b7" : "#fca5a5",
              padding: "6px 9px",
              borderRadius: 9,
              background: feedback.ok ? "rgba(48,209,88,0.14)" : "rgba(248,113,113,0.14)",
            }}
          >
            {feedback.text}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
          <button
            type="button"
            className="primary-btn"
            disabled={busy}
            style={{ flex: 1, padding: "8px 12px", fontSize: 12.5, opacity: busy ? 0.55 : 1 }}
            onClick={handleInstall}
          >
            {installed ? t.agyReinstallBtn : t.agyInstallBtn}
          </button>
          {installed && (
            <>
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                style={{ padding: "8px 10px", fontSize: 12 }}
                onClick={handleRefresh}
              >
                {t.agyCheckBtn}
              </button>
              <button
                type="button"
                className="secondary-btn"
                disabled={busy}
                style={{ padding: "8px 10px", fontSize: 12, color: "#fca5a5" }}
                onClick={handleUninstall}
              >
                {t.agyUninstallBtn}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
