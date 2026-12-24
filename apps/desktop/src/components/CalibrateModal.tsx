import { useEffect, useState } from "react";
import {
  clampPct,
  type AppLanguage,
  type PoolOverride,
  type ProviderId,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";

interface CalibrateModalProps {
  open: boolean;
  provider: ProviderId;
  poolId: string;
  poolName: string;
  has5hWindow: boolean;
  initialH5Pct: number;
  initialWeeklyPct: number;
  lang: AppLanguage;
  onSave: (override: PoolOverride) => void;
  onClose: () => void;
}

export function CalibrateModal({
  open,
  provider,
  poolId,
  poolName,
  has5hWindow,
  initialH5Pct,
  initialWeeklyPct,
  lang,
  onSave,
  onClose,
}: CalibrateModalProps) {
  const t = getMessages(lang);
  const [h5, setH5] = useState(initialH5Pct);
  const [wk, setWk] = useState(initialWeeklyPct);

  useEffect(() => {
    setH5(initialH5Pct);
    setWk(initialWeeklyPct);
  }, [initialH5Pct, initialWeeklyPct, open]);

  const handleMarkNow = () => {
    const now = Date.now();
    onSave({
      provider,
      poolId,
      h5RemainingPct: 100,
      h5ResetAt: has5hWindow ? new Date(now + 5 * 3600 * 1000).toISOString() : null,
      weeklyRemainingPct: clampPct(wk),
      weeklyResetAt: new Date(now + 7 * 24 * 3600 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    });
    onClose();
  };

  const handleSave = () => {
    const now = Date.now();
    onSave({
      provider,
      poolId,
      h5RemainingPct: clampPct(h5),
      h5ResetAt: has5hWindow ? new Date(now + 5 * 3600 * 1000).toISOString() : null,
      weeklyRemainingPct: clampPct(wk),
      weeklyResetAt: new Date(now + 7 * 24 * 3600 * 1000).toISOString(),
      updatedAt: new Date(now).toISOString(),
    });
    onClose();
  };

  return (
    <div className={`bottom-sheet ${open ? "open" : ""}`} aria-hidden={!open} inert={!open}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <strong style={{ fontSize: 14 }}>
          {t.calModalTitle} · {poolName}
        </strong>
        <button type="button" className="pill-sm" onClick={onClose}>
          {t.close}
        </button>
      </div>

      {has5hWindow && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
            <span>{t.calH5Pct}</span>
            <strong className="mono">{h5}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={h5}
            onChange={(e) => setH5(Number(e.target.value))}
            style={{ width: "100%", accentColor: "#0a84ff" }}
          />
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
          <span>{t.calWkPct}</span>
          <strong className="mono" style={{ color: "var(--inner-accent)" }}>{wk}%</strong>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={wk}
          onChange={(e) => setWk(Number(e.target.value))}
          style={{ width: "100%", accentColor: "#64d2ff" }}
        />
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        {has5hWindow && (
          <button type="button" className="secondary-btn" style={{ flex: 1 }} onClick={handleMarkNow}>
            {t.calMarkNow}
          </button>
        )}
        <button type="button" className="primary-btn" style={{ flex: 1 }} onClick={handleSave}>
          {t.calSave}
        </button>
      </div>
    </div>
  );
}
