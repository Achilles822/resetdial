import { useEffect, useState } from "react";
import {
  formatCentsUsd,
  formatPctValue,
  type AppLanguage,
  type CursorQuotaResult,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";
import { openExternalUrl } from "../lib/desktop";

interface CursorSetupModalProps {
  open: boolean;
  token: string;
  cursorQuota: CursorQuotaResult | null;
  lang: AppLanguage;
  onVerifyAndSave: (rawToken: string) => Promise<CursorQuotaResult>;
  onClear: () => void;
  onClose: () => void;
}

export function CursorSetupModal({
  open,
  token,
  cursorQuota,
  lang,
  onVerifyAndSave,
  onClear,
  onClose,
}: CursorSetupModalProps) {
  const t = getMessages(lang);
  const [draft, setDraft] = useState(token);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(token);
      setFeedback(null);
    }
  }, [open, token]);

  const status = cursorQuota?.status ?? (token.trim() ? "error" : "unconfigured");
  const badgeStyle =
    status === "exact"
      ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
      : status === "auth_expired"
        ? { background: "rgba(248,113,113,0.2)", color: "#fca5a5" }
        : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" };
  const badgeText =
    status === "exact"
      ? t.cursorGuideBadgeOk
      : status === "auth_expired"
        ? t.cursorGuideBadgeExpired
        : t.cursorGuideBadgeUnset;

  const handleSubmit = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await onVerifyAndSave(draft);
      if (res.ok) {
        const plan = res.membershipType ? res.membershipType.toUpperCase() : "Cursor";
        const pct = res.individual?.remainingPct;
        const remUsd = formatCentsUsd(res.individual?.remainingCents);
        const detail = [
          plan,
          pct !== null && pct !== undefined ? `${formatPctValue(pct)}%` : null,
          remUsd ?? null,
        ]
          .filter(Boolean)
          .join(" · ");
        setFeedback({
          ok: true,
          text: lang === "zh" ? `验证成功：${detail}` : `Connected: ${detail}`,
        });
        window.setTimeout(() => onClose(), 850);
      } else {
        setFeedback({
          ok: false,
          text:
            res.status === "auth_expired"
              ? lang === "zh"
                ? "Cookie 无效或已过期，请从浏览器重新复制 WorkosCursorSessionToken"
                : "Session expired or invalid — please recopy WorkosCursorSessionToken"
              : res.errorMessage ?? "Verification failed",
        });
      }
    } finally {
      setTesting(false);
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
            <strong style={{ fontSize: 15, whiteSpace: "nowrap" }}>{t.cursorModalTitle}</strong>
            <span className="status-chip" style={badgeStyle}>
              {badgeText}
            </span>
          </div>
          <button type="button" className="pill-sm" onClick={onClose}>
            {t.cursorLater}
          </button>
        </div>

        <div className="step-box">
          <div className="step-head">
            <span className="step-num">1</span>
            <span>{t.cursorGuideStep1}</span>
          </div>
          <div>
            <button
              type="button"
              className="pill-sm"
              style={{
                background: "rgba(125,211,252,0.18)",
                borderColor: "rgba(125,211,252,0.45)",
                color: "#fff",
              }}
              onClick={() => openExternalUrl("https://cursor.com/dashboard/usage")}
            >
              {t.cursorOpenPage}
            </button>
          </div>
        </div>

        <div className="step-box">
          <div className="step-head">
            <span className="step-num">2</span>
            <span>{lang === "zh" ? "复制登录态 Cookie" : "Copy Session Cookie"}</span>
          </div>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.72)" }}>
            {t.cursorGuideStep2}
          </div>
        </div>

        <div className="step-box">
          <div className="step-head">
            <span className="step-num">3</span>
            <span>{t.cursorGuideStep3}</span>
          </div>
          <input
            type="password"
            className="text-input mono"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t.cursorTokenPlaceholder}
          />

          {feedback && (
            <div
              style={{
                fontSize: 11,
                color: feedback.ok ? "#6ee7b7" : "#fca5a5",
                padding: "5px 9px",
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
              disabled={testing || !draft.trim()}
              style={{
                flex: 1,
                padding: "8px 12px",
                fontSize: 12.5,
                opacity: testing || !draft.trim() ? 0.5 : 1,
              }}
              onClick={handleSubmit}
            >
              {testing ? t.cursorTesting : t.cursorTestSave}
            </button>
            {token.trim() && (
              <button
                type="button"
                className="secondary-btn"
                style={{ padding: "8px 12px", fontSize: 12 }}
                onClick={() => {
                  setDraft("");
                  setFeedback(null);
                  onClear();
                }}
              >
                {t.cursorClearToken}
              </button>
            )}
          </div>
        </div>

        <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.5)", textAlign: "center" }}>
          {t.cursorLocalOnlyHint}
        </div>
      </div>
    </div>
  );
}
