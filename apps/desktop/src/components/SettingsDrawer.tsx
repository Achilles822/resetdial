import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  APP_NAME,
  GITHUB_REPO_URL,
  PROVIDER_IDS,
  PROVIDER_MAP,
  type AntigravitySidecarStatus,
  type CursorQuotaResult,
  type DesktopSettings,
  type LocalToolKey,
  type LocalToolUsage,
  type ProviderId,
} from "@reset-monitor/shared";
import { getMessages } from "../lib/i18n";
import { isTauriRuntime, openExternalUrl, pickDirectoryDialog } from "../lib/desktop";

export function MinimizeButton({ label }: { label: string }) {
  if (!isTauriRuntime()) return null;
  return (
    <button
      type="button"
      className="icon-btn"
      title={label}
      aria-label={label}
      onClick={() => void invoke("minimize_main_window").catch(console.error)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16" /></svg>
    </button>
  );
}

interface SettingsDrawerProps {
  open: boolean;
  covered: boolean;
  settings: DesktopSettings;
  localUsage: LocalToolUsage[];
  agySidecar: AntigravitySidecarStatus | null;
  cursorQuota: CursorQuotaResult | null;
  onSave: (next: DesktopSettings) => Promise<void>;
  onOpenAntigravitySetup: () => void;
  onOpenCursorSetup: () => void;
  onRerunOnboarding: () => void;
  onClose: () => void;
}

const LOCAL_TOOLS: Array<{
  key: LocalToolKey;
  label: string;
  dialogTitle: string;
  defaultHint: string;
}> = [
  {
    key: "antigravity",
    label: "Antigravity",
    dialogTitle: "Select ResetDial Antigravity data folder",
    defaultHint: "~/.resetdial",
  },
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

export function SettingsDrawer({
  open,
  covered,
  settings,
  localUsage,
  agySidecar,
  cursorQuota,
  onSave,
  onOpenAntigravitySetup,
  onOpenCursorSetup,
  onRerunOnboarding,
  onClose,
}: SettingsDrawerProps) {
  const [draft, setDraft] = useState<DesktopSettings>(settings);
  const [showPaths, setShowPaths] = useState(false);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [tempOrder, setTempOrder] = useState<ProviderId[]>([...PROVIDER_IDS]);
  const [dragState, setDragState] = useState<{
    id: ProviderId;
    startY: number;
    currentY: number;
    startIdx: number;
    step: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sortListRef = useRef<HTMLDivElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setDraft(settings);
      setShowPaths(false);
      setOrderModalOpen(false);
      setDragState(null);
      setSaveFailed(false);
      scrollRef.current?.scrollTo(0, 0);
    }
    wasOpen.current = open;
  }, [open, settings]);

  useEffect(() => {
    if (!open || covered) return;
    const target = orderModalOpen ? sortListRef.current : panel.current;
    target?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || saving) return;
      if (orderModalOpen) {
        setOrderModalOpen(false);
        setDragState(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [open, covered, orderModalOpen, saving, onClose]);

  // Cursor 独立弹窗验证保存后，同步最新 token 到草稿，防止点保存时覆盖回旧值
  useEffect(() => {
    setDraft((prev) =>
      prev.cursorSessionToken === settings.cursorSessionToken
        ? prev
        : { ...prev, cursorSessionToken: settings.cursorSessionToken }
    );
  }, [settings.cursorSessionToken]);

  const effectiveOrder = useMemo<ProviderId[]>(() => {
    const out: ProviderId[] = [];
    for (const id of draft.providerOrder ?? []) {
      if (PROVIDER_MAP[id] && !out.includes(id)) out.push(id);
    }
    for (const id of PROVIDER_IDS) {
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }, [draft.providerOrder]);

  const orderedProviders = useMemo(
    () => effectiveOrder.map((id) => PROVIDER_MAP[id]),
    [effectiveOrder]
  );

  const lang = draft.language;
  const t = getMessages(lang);

  const patchDraft = (patch: Partial<DesktopSettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const openOrderModal = () => {
    setTempOrder([...effectiveOrder]);
    setDragState(null);
    setOrderModalOpen(true);
  };

  const handleSortPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    id: ProviderId,
    idx: number
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    // 测量相邻列表项的实际步长（高度 + 间距），用于顺滑实时换位
    let step = 54;
    if (sortListRef.current) {
      const items = sortListRef.current.querySelectorAll<HTMLElement>("[data-sort-item]");
      if (items.length >= 2) {
        const r0 = items[0].getBoundingClientRect();
        const r1 = items[1].getBoundingClientRect();
        const measured = r1.top - r0.top;
        if (measured > 20) step = measured;
      }
    }

    setDragState({
      id,
      startY: e.clientY,
      currentY: e.clientY,
      startIdx: idx,
      step,
    });
  };

  const handleSortPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const nextY = e.clientY;
    const deltaSlots = Math.round((nextY - dragState.startY) / dragState.step);
    const targetIdx = Math.max(0, Math.min(tempOrder.length - 1, dragState.startIdx + deltaSlots));
    const currentIdx = tempOrder.indexOf(dragState.id);

    if (currentIdx !== -1 && targetIdx !== currentIdx) {
      const next = [...tempOrder];
      const [moved] = next.splice(currentIdx, 1);
      next.splice(targetIdx, 0, moved);
      setTempOrder(next);
    }
    setDragState((prev) => (prev ? { ...prev, currentY: nextY } : null));
  };

  const handleSortPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragState(null);
  };

  const handleApplyOrder = () => {
    const subSet = new Set(draft.subscribedProviders);
    const nextSubs = tempOrder.filter((id) => subSet.has(id));
    patchDraft({
      providerOrder: [...tempOrder],
      subscribedProviders: nextSubs.length > 0 ? nextSubs : draft.subscribedProviders,
    });
    setOrderModalOpen(false);
    setDragState(null);
  };

  const handleCopyRedactedDiagnostics = async () => {
    const payload = {
      app: APP_NAME,
      version: __APP_VERSION__,
      generatedAt: new Date().toISOString(),
      claudePlanTier: draft.claudePlanTier,
      antigravitySidecar: agySidecar
        ? {
            installed: agySidecar.installed,
            synced: agySidecar.synced,
            nodeAvailable: agySidecar.nodeAvailable,
            tierName: agySidecar.tierName,
          }
        : null,
      tools: localUsage.map((u) => ({
        provider: u.provider,
        accuracy: u.accuracy,
        detected: u.detected,
        pathSource: u.pathSource,
        filesScanned: u.filesScanned,
        hasH5: u.h5RemainingPct !== null,
        hasWeekly: u.weeklyRemainingPct !== null,
        pools: Object.keys(u.pools ?? {}),
        lastEventAt: u.lastEventAt,
        diagnostics: u.diagnostics ?? null,
      })),
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleSub = (id: ProviderId) => {
    const cur = draft.subscribedProviders;
    if (cur.includes(id)) {
      if (cur.length <= 1) return;
      patchDraft({ subscribedProviders: cur.filter((x) => x !== id) });
    } else {
      const nextSet = new Set<ProviderId>([...cur, id]);
      const orderedNext = effectiveOrder.filter((pid) => nextSet.has(pid));
      patchDraft({ subscribedProviders: orderedNext });
      if (id === "cursor" && !draft.cursorSessionToken.trim()) {
        onOpenCursorSetup();
      } else if (id === "antigravity" && !agySidecar?.synced) {
        onOpenAntigravitySetup();
      }
    }
  };

  const handleBrowse = async (tool: LocalToolKey) => {
    const meta = LOCAL_TOOLS.find((item) => item.key === tool);
    const picked = await pickDirectoryDialog(meta?.dialogTitle ?? "Select data folder");
    if (!picked) return;
    patchDraft({ customLogPaths: { ...draft.customLogPaths, [tool]: picked } });
  };

  const handleResetDir = (tool: LocalToolKey) => {
    const nextPaths = { ...draft.customLogPaths };
    delete nextPaths[tool];
    patchDraft({ customLogPaths: nextPaths });
  };

  const handleCancel = () => {
    setDraft(settings);
    onClose();
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await onSave({ ...draft, notifiedEventIds: settings.notifiedEventIds, poolOverrides: settings.poolOverrides });
      onClose();
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const agySynced = Boolean(agySidecar?.synced);
  const agyInstalled = Boolean(agySidecar?.installed);
  const agyBadgeStyle = agySynced
    ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
    : agyInstalled
      ? { background: "rgba(251,191,36,0.2)", color: "#fcd34d" }
      : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" };
  const agyBadgeText = agySynced
    ? t.agyBadgeSynced
    : agyInstalled
      ? t.agyBadgePending
      : t.agyBadgeUnset;

  const cStatus =
    cursorQuota?.status ?? (draft.cursorSessionToken.trim() ? "error" : "unconfigured");
  const cBadgeStyle =
    cStatus === "exact"
      ? { background: "rgba(48,209,88,0.2)", color: "#6ee7b7" }
      : cStatus === "auth_expired"
        ? { background: "rgba(248,113,113,0.2)", color: "#fca5a5" }
        : { background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.65)" };
  const cBadgeText =
    cStatus === "exact"
      ? t.cursorGuideBadgeOk
      : cStatus === "auth_expired"
        ? t.cursorGuideBadgeExpired
        : t.cursorGuideBadgeUnset;
  const cBtnText =
    cStatus === "exact"
      ? t.cursorBtnManage
      : cStatus === "auth_expired"
        ? t.cursorBtnUpdate
        : t.cursorBtnSetup;

  return (
    <div className={`full-modal no-scroll ${open ? "open" : ""}`} aria-hidden={!open || covered} inert={!open || covered}
      role="dialog" aria-modal="true" aria-label={t.stTitle} ref={panel} tabIndex={-1}>
      <header className="settings-bar" inert={orderModalOpen}>
        <strong>{t.stTitle}</strong>
        <div className="icon-group">
          <MinimizeButton label={t.minimize} />
          <button type="button" className="icon-btn" aria-label={t.closeSettings}
            title={t.closeSettings} disabled={saving} onClick={handleCancel}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </div>
      </header>
      <div className="full-modal-scroll" ref={scrollRef} inert={orderModalOpen || saving}>
        {/* 多语言切换（默认中文） */}
        <div className="sw-row">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblLang}</div>
          </div>
          <div className="lang-seg">
            <div
              className="lang-thumb"
              style={{ transform: lang === "zh" ? "translateX(0%)" : "translateX(100%)" }}
            />
            <button
              type="button"
              className={lang === "zh" ? "active" : ""}
              onClick={() => patchDraft({ language: "zh" })}
            >
              中文
            </button>
            <button
              type="button"
              className={lang === "en" ? "active" : ""}
              onClick={() => patchDraft({ language: "en" })}
            >
              English
            </button>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
          }}
        >
          <div className="settings-section">
            {t.secSubs}
          </div>
          <button type="button" className="outline-btn-sm" onClick={openOrderModal}>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M7 15l5 5 5-5" />
              <path d="M7 9l5-5 5 5" />
            </svg>
            <span>{t.sortProvidersBtn}</span>
          </button>
        </div>
        <div className="sub-grid">
          {orderedProviders.map((p) => {
            const on = draft.subscribedProviders.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`sub-opt ${on ? "on" : ""}`}
                aria-pressed={on}
                onClick={() => toggleSub(p.id)}
              >
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{p.shortName}</span>
                <span className="chk">{on ? "✓" : ""}</span>
              </button>
            );
          })}
        </div>

      <div className="settings-section">
        {t.secAlerts}
      </div>

      <div className="sw-row">
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblNotify}</div>
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)" }}>{t.lblNotifySub}</div>
        </div>
        <button
          type="button"
          role="switch" aria-label={t.lblNotify} aria-checked={draft.enableSystemNotifications}
          className={`switch ${draft.enableSystemNotifications ? "on" : ""}`}
          onClick={() =>
            patchDraft({ enableSystemNotifications: !draft.enableSystemNotifications })
          }
        >
          <span className="knob" />
        </button>
      </div>

      <div className="sw-row">
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblFw}</div>
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)" }}>{t.lblFwSub}</div>
        </div>
        <button
          type="button"
          role="switch" aria-label={t.lblFw} aria-checked={draft.enableFireworks}
          className={`switch ${draft.enableFireworks ? "on" : ""}`}
          onClick={() => patchDraft({ enableFireworks: !draft.enableFireworks })}
        >
          <span className="knob" />
        </button>
      </div>

      <div className="settings-section">{t.sources}</div>
      {/* Antigravity 自研官方 Sidecar 同步器 */}
      <div className="sw-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>
              {t.agySyncTitle}
            </span>
            <span className="status-chip" style={agyBadgeStyle}>
              {agyBadgeText}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)", marginTop: 2 }}>
            {t.agySyncSub}
          </div>
        </div>
        <button type="button" className="pill-sm" onClick={onOpenAntigravitySetup}>
          {agyInstalled ? t.cursorBtnManage : t.cursorBtnSetup}
        </button>
      </div>

      {/* Cursor 账单额度单行入口 */}
      <div className="sw-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>
              {t.cursorGuideTitle}
            </span>
            <span className="status-chip" style={cBadgeStyle}>
              {cBadgeText}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)", marginTop: 2 }}>
            {t.cursorGuideSub}
          </div>
        </div>
        <button type="button" className="pill-sm" onClick={onOpenCursorSetup}>
          {cBtnText}
        </button>
      </div>

      {/* 本机日志自动读取 + 诊断面板 */}
      <div className="sw-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t.lblLocal}</span>
            <button
              type="button"
              className="pill-sm"
              aria-expanded={showPaths}
              onClick={() => setShowPaths((v) => !v)}
            >
              {showPaths ? t.hideDiagBtn : t.diagBtn}
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)", marginTop: 2 }}>
            {t.lblLocalSub}
          </div>
        </div>
        <button
          type="button"
          role="switch" aria-label={t.lblLocal} aria-checked={draft.enableLocalLogs}
          className={`switch ${draft.enableLocalLogs ? "on" : ""}`}
          onClick={() => patchDraft({ enableLocalLogs: !draft.enableLocalLogs })}
        >
          <span className="knob" />
        </button>
      </div>

      {showPaths && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 6,
              padding: "6px 10px",
              borderRadius: 12,
              background: "rgba(0,0,0,0.22)",
              border: "1px solid rgba(255,255,255,0.08)",
              fontSize: 11,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <span style={{ opacity: 0.72 }}>{t.claudePlanLabel}</span>
              {(["pro", "max5", "max20"] as const).map((tier) => {
                const active = draft.claudePlanTier === tier;
                const label = tier === "pro" ? "Pro" : tier === "max5" ? "Max 5x" : "Max 20x";
                return (
                  <button
                    key={tier}
                    type="button"
                    className="pill-sm"
                    style={
                      active
                        ? {
                            background: "rgba(125,211,252,0.24)",
                            borderColor: "rgba(125,211,252,0.6)",
                            color: "#fff",
                          }
                        : undefined
                    }
                    onClick={() => patchDraft({ claudePlanTier: tier })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="pill-sm"
              onClick={handleCopyRedactedDiagnostics}
            >
              {copiedDiag ? t.copiedDiag : t.copyDiag}
            </button>
          </div>

          {LOCAL_TOOLS.map((item) => {
            const info = localUsage.find((u) => u.provider === item.key);
            const hasCustom = Boolean(draft.customLogPaths[item.key]);
            const acc = info?.accuracy ?? "unlinked";
            const badgeColor =
              acc === "exact"
                ? "#6ee7b7"
                : acc === "estimated"
                  ? "#fcd34d"
                  : "rgba(255,255,255,0.52)";
            const badgeText =
              acc === "exact"
                ? t.badgeExact
                : acc === "estimated"
                  ? t.badgeEstimated
                  : t.badgeUnlinked;
            const diag = info?.diagnostics;
            return (
              <div
                key={item.key}
                style={{
                  padding: "8px 10px",
                  borderRadius: 12,
                  background: "rgba(0,0,0,0.26)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  fontSize: 11,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>
                    {item.label} ·{" "}
                    <span style={{ color: badgeColor }}>{badgeText}</span>
                  </strong>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button type="button" className="pill-sm" onClick={() => handleBrowse(item.key)}>
                      {t.chooseDir}
                    </button>
                    {hasCustom && (
                      <button type="button" className="pill-sm" onClick={() => handleResetDir(item.key)}>
                        {t.resetDir}
                      </button>
                    )}
                  </div>
                </div>
                <div
                  className="mono"
                  style={{
                    marginTop: 4,
                    opacity: 0.58,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {draft.customLogPaths[item.key] ?? info?.resolvedPath ?? item.defaultHint}
                </div>
                {diag && (
                  <div style={{ marginTop: 4, fontSize: 10.5, color: "rgba(255,255,255,0.62)", lineHeight: 1.4 }}>
                    <div>
                      {t.diagSummary(diag.scannedFiles, diag.matchedEntries, diag.dedupedEntries)}
                      {diag.detectedPlan ? ` · ${diag.detectedPlan}` : ""}
                      {diag.accountHint ? ` · ${diag.accountHint}` : ""}
                    </div>
                    <div style={{ opacity: 0.72 }}>{diag.note}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 底部版本号（自动取自 package.json）+ GitHub 图标跳转按钮 */}
      <div
        style={{
          marginTop: "auto",
          paddingTop: 6,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 11,
          color: "rgba(255,255,255,0.52)",
        }}
      >
        <button type="button" className="pill-sm" onClick={onRerunOnboarding}>
          {t.rerunOnboarding}
        </button>
        <span className="mono">
          {APP_NAME} v{__APP_VERSION__}
        </span>
        <button
          type="button"
          className="pill-sm"
          title={t.githubTip}
          aria-label={t.githubTip}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: "4px 10px",
          }}
          onClick={() => openExternalUrl(GITHUB_REPO_URL)}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.98 10.98 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
          </svg>
          <span>GitHub</span>
        </button>
      </div>

      </div>
      <footer inert={orderModalOpen}>
        {saveFailed && <div role="alert">{t.saveFailed}</div>}
        <div className="settings-bar">
          <button
            type="button"
            className="secondary-btn"
            style={{ flex: 1 }}
            disabled={saving}
            onClick={handleCancel}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            className="primary-btn"
            style={{ flex: 1 }}
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? t.saving : t.save}
          </button>
        </div>
      </footer>

      {/* 首页 Tab 顺序拖拽排序弹窗 */}
      <div
        className={`dialog-backdrop ${orderModalOpen ? "open" : ""}`}
        aria-hidden={!orderModalOpen} inert={!orderModalOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setOrderModalOpen(false);
            setDragState(null);
          }
        }}
      >
        <div className="dialog-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 15 }}>{t.sortModalTitle}</strong>
            <button
              type="button"
              className="pill-sm"
              onClick={() => {
                setOrderModalOpen(false);
                setDragState(null);
              }}
            >
              {t.close}
            </button>
          </div>

          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.62)", lineHeight: 1.45 }}>
            {t.sortModalDesc}
          </div>

          <div className="sort-list" ref={sortListRef} tabIndex={-1}>
            {tempOrder.map((pid, idx) => {
              const meta = PROVIDER_MAP[pid];
              const isSubscribed = draft.subscribedProviders.includes(pid);
              const isDragging = dragState?.id === pid;
              const dragOffsetY = isDragging
                ? dragState.currentY -
                  dragState.startY -
                  (idx - dragState.startIdx) * dragState.step
                : 0;

              return (
                <div
                  key={pid}
                  data-sort-item={pid}
                  className={`sort-item ${isDragging ? "dragging" : ""}`}
                  style={
                    isDragging
                      ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` }
                      : undefined
                  }
                  onPointerDown={(e) => handleSortPointerDown(e, pid, idx)}
                  onPointerMove={handleSortPointerMove}
                  onPointerUp={handleSortPointerEnd}
                  onPointerCancel={handleSortPointerEnd}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                    <span className="sort-rank mono">{idx + 1}</span>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{meta.shortName}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      className="status-chip"
                      style={
                        isSubscribed
                          ? { background: "rgba(10,132,255,0.22)", color: "#7dd3fc" }
                          : { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.48)" }
                      }
                    >
                      {isSubscribed ? t.sortModalActive : t.sortModalInactive}
                    </span>
                    <span className="sort-handle" aria-hidden="true">
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <circle cx="9" cy="6" r="1.7" />
                        <circle cx="15" cy="6" r="1.7" />
                        <circle cx="9" cy="12" r="1.7" />
                        <circle cx="15" cy="12" r="1.7" />
                        <circle cx="9" cy="18" r="1.7" />
                        <circle cx="15" cy="18" r="1.7" />
                      </svg>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="secondary-btn"
              style={{ flex: 1 }}
              onClick={() => {
                setOrderModalOpen(false);
                setDragState(null);
              }}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              className="primary-btn"
              style={{ flex: 1 }}
              onClick={handleApplyOrder}
            >
              {t.sortModalDone}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
