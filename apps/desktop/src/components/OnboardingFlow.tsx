import { useState } from "react";
import {
  PROVIDERS,
  type AntigravitySidecarStatus,
  type AppLanguage,
  type CursorQuotaResult,
  type DesktopSettings,
  type LocalToolKey,
  type LocalToolUsage,
  type ProviderId,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";
import { pickDirectoryDialog } from "../lib/desktop";

interface OnboardingFlowProps {
  open: boolean;
  settings: DesktopSettings;
  localUsage: LocalToolUsage[];
  agySidecar: AntigravitySidecarStatus | null;
  cursorQuota: CursorQuotaResult | null;
  onUpdate: (patch: Partial<DesktopSettings>) => void;
  onReprobe: (customPaths: Partial<Record<LocalToolKey, string>>) => void;
  onOpenAntigravitySetup: () => void;
  onOpenCursorSetup: () => void;
  onComplete: () => void;
}

const LOCAL_TOOLS: Array<{
  key: LocalToolKey;
  label: string;
  dialogTitle: string;
  defaultHint: string;
}> = [
  {
    key: "codex",
    label: "Codex CLI",
    dialogTitle: "Select Codex sessions folder",
    defaultHint: "~/.codex/sessions",
  },
  {
    key: "claude",
    label: "Claude Code",
    dialogTitle: "Select Claude projects folder",
    defaultHint: "~/.claude/projects",
  },
];

export function OnboardingFlow({
  open,
  settings,
  localUsage,
  agySidecar,
  cursorQuota,
  onUpdate,
  onReprobe,
  onOpenAntigravitySetup,
  onOpenCursorSetup,
  onComplete,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const lang: AppLanguage = settings.language;
  const t = getMessages(lang);

  const toggleProvider = (id: ProviderId) => {
    const cur = settings.subscribedProviders;
    if (cur.includes(id)) {
      if (cur.length <= 1) return;
      onUpdate({ subscribedProviders: cur.filter((x) => x !== id) });
    } else {
      onUpdate({ subscribedProviders: [...cur, id] });
    }
  };

  const handleBrowse = async (tool: LocalToolKey) => {
    const meta = LOCAL_TOOLS.find((item) => item.key === tool);
    const picked = await pickDirectoryDialog(meta?.dialogTitle ?? "Select data folder");
    if (!picked) return;
    const nextPaths = { ...settings.customLogPaths, [tool]: picked };
    onUpdate({ customLogPaths: nextPaths });
    onReprobe(nextPaths);
  };

  return (
    <div className={`full-modal ${open ? "open" : ""}`} aria-hidden={!open} inert={!open}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11.5, color: "#7dd3fc", fontWeight: 600 }}>
          {step === 1 ? t.obStep1Badge : t.obStep2Badge}
        </span>
        <div className="lang-seg">
          <div
            className="lang-thumb"
            style={{ transform: lang === "zh" ? "translateX(0%)" : "translateX(100%)" }}
          />
          <button
            type="button"
            className={lang === "zh" ? "active" : ""}
            onClick={() => onUpdate({ language: "zh" })}
          >
            中文
          </button>
          <button
            type="button"
            className={lang === "en" ? "active" : ""}
            onClick={() => onUpdate({ language: "en" })}
          >
            English
          </button>
        </div>
      </div>

      {step === 1 ? (
        <>
          <div style={{ marginTop: 8 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
              {t.obStep1Title}
            </h1>
            <p style={{ marginTop: 6, fontSize: 12.5, color: "rgba(255,255,255,0.68)", lineHeight: 1.55 }}>
              {t.obStep1Desc}
            </p>
          </div>

          <div className="sub-grid" style={{ marginTop: 10 }}>
            {PROVIDERS.map((p) => {
              const on = settings.subscribedProviders.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`sub-opt ${on ? "on" : ""}`}
                  style={{ flexDirection: "column", minHeight: 96 }}
                  onClick={() => toggleProvider(p.id)}
                >
                  <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 13.5 }}>{p.shortName}</strong>
                    <span className="chk">{on ? "✓" : ""}</span>
                  </div>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.66)", lineHeight: 1.45 }}>
                    {p.description[lang]}
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: "auto", paddingTop: 12 }}>
            <button type="button" className="primary-btn" onClick={() => setStep(2)}>
              {t.obNext} ({settings.subscribedProviders.length})
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ marginTop: 6 }}>
            <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>
              {t.obStep2Title}
            </h1>
            <p style={{ marginTop: 5, fontSize: 12, color: "rgba(255,255,255,0.68)", lineHeight: 1.5 }}>
              {t.obStep2Desc}
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            {settings.subscribedProviders.includes("antigravity") && (
              <div className="sw-row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>
                      {t.agySyncTitle}
                    </span>
                    <span
                      className="status-chip"
                      style={
                        agySidecar?.synced
                          ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
                          : agySidecar?.installed
                            ? { background: "rgba(251,191,36,0.2)", color: "#fcd34d" }
                            : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" }
                      }
                    >
                      {agySidecar?.synced
                        ? t.agyBadgeSynced
                        : agySidecar?.installed
                          ? t.agyBadgePending
                          : t.agyBadgeUnset}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.58)", marginTop: 2 }}>
                    {t.agySyncSub}
                  </div>
                </div>
                <button type="button" className="pill-sm" onClick={onOpenAntigravitySetup}>
                  {agySidecar?.installed ? t.cursorBtnManage : t.cursorBtnSetup}
                </button>
              </div>
            )}

            {LOCAL_TOOLS.map((item) => {
              const info = localUsage.find((u) => u.provider === item.key);
              const acc = info?.accuracy ?? "unlinked";
              const pillBg =
                acc === "exact"
                  ? "rgba(48,209,88,0.2)"
                  : acc === "estimated"
                    ? "rgba(251,191,36,0.2)"
                    : "rgba(255,255,255,0.1)";
              const pillColor =
                acc === "exact"
                  ? "#6ee7b7"
                  : acc === "estimated"
                    ? "#fcd34d"
                    : "rgba(255,255,255,0.65)";
              const pillLabel =
                acc === "exact"
                  ? t.badgeExact
                  : acc === "estimated"
                    ? t.badgeEstimated
                    : t.badgeUnlinked;
              return (
                <div key={item.key} className="sw-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                      <span>{item.label}</span>
                      <span
                        style={{
                          fontSize: 10.5,
                          padding: "1px 7px",
                          borderRadius: 99,
                          background: pillBg,
                          color: pillColor,
                        }}
                      >
                        {pillLabel}
                      </span>
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        color: "rgba(255,255,255,0.56)",
                        marginTop: 3,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {info?.resolvedPath ?? item.defaultHint}
                    </div>
                  </div>
                  <button type="button" className="pill-sm" onClick={() => handleBrowse(item.key)}>
                    {t.chooseDir}
                  </button>
                </div>
              );
            })}
          </div>

          {settings.subscribedProviders.includes("cursor") && (
            <div className="sw-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>
                    {t.cursorGuideTitle}
                  </span>
                  <span
                    className="status-chip"
                    style={
                      cursorQuota?.status === "exact"
                        ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
                        : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" }
                    }
                  >
                    {cursorQuota?.status === "exact"
                      ? t.cursorGuideBadgeOk
                      : t.cursorGuideBadgeUnset}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.58)", marginTop: 2 }}>
                  {t.cursorGuideSub}
                </div>
              </div>
              <button type="button" className="pill-sm" onClick={onOpenCursorSetup}>
                {cursorQuota?.status === "exact" ? t.cursorBtnManage : t.cursorBtnSetup}
              </button>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            <div className="sw-row">
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblNotify}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{t.lblNotifySub}</div>
              </div>
              <button
                type="button"
                className={`switch ${settings.enableSystemNotifications ? "on" : ""}`}
                onClick={() =>
                  onUpdate({ enableSystemNotifications: !settings.enableSystemNotifications })
                }
              >
                <span className="knob" />
              </button>
            </div>

            <div className="sw-row">
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblFw}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{t.lblFwSub}</div>
              </div>
              <button
                type="button"
                className={`switch ${settings.enableFireworks ? "on" : ""}`}
                onClick={() => onUpdate({ enableFireworks: !settings.enableFireworks })}
              >
                <span className="knob" />
              </button>
            </div>
          </div>

          <div style={{ marginTop: "auto", display: "flex", gap: 8, paddingTop: 10 }}>
            <button type="button" className="secondary-btn" onClick={() => setStep(1)}>
              {t.obBack}
            </button>
            <button type="button" className="primary-btn" style={{ flex: 1 }} onClick={onComplete}>
              {t.obStart}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
