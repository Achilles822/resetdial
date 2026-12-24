import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APP_NAME,
  DEFAULT_DESKTOP_SETTINGS,
  PROVIDER_MAP,
  clampPct,
  formatCentsUsd,
  formatLocalResetClock,
  formatPctValue,
  formatRemainingDuration,
  isPendingStatus,
  poolOverrideKey,
  type AntigravitySidecarStatus,
  type ClaudePlanTier,
  type CursorQuotaResult,
  type DesktopSettings,
  type LocalToolKey,
  type LocalToolUsage,
  type PoolOverride,
  type ProviderId,
  type QuotaAccuracy,
  type ResetsApiResponse,
} from "@reset-monitor/shared";
import { getMessages } from "./lib/i18n";
import {
  beginWindowDrag,
  endWindowDrag,
  fetchCursorQuota,
  getAntigravitySidecarStatus,
  installAntigravitySidecar,
  isTauriRuntime,
  listenTrayRefresh,
  loadDesktopSettings,
  probeLocalIdeUsage,
  saveDesktopSettings,
  sendNativeNotification,
  uninstallAntigravitySidecar,
  updateWindowDrag,
} from "./lib/desktop";
import { OpticalDualDial } from "./components/OpticalDualDial";
import { FireworksCanvas } from "./components/FireworksCanvas";
import { CalendarSheet } from "./components/CalendarSheet";
import { OnboardingFlow } from "./components/OnboardingFlow";
import { MinimizeButton, SettingsDrawer } from "./components/SettingsDrawer";
import { CalibrateModal } from "./components/CalibrateModal";
import { CursorSetupModal } from "./components/CursorSetupModal";
import { AntigravitySetupModal } from "./components/AntigravitySetupModal";

const POLL_INTERVAL_MS = 10 * 60 * 1000;
const LOCAL_PROBE_INTERVAL_MS = 30 * 1000;
const CURSOR_POLL_INTERVAL_MS = 5 * 60 * 1000;

export function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_DESKTOP_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [resetsData, setResetsData] = useState<ResetsApiResponse | null>(null);
  const [online, setOnline] = useState(true);
  const [localUsage, setLocalUsage] = useState<LocalToolUsage[]>([]);
  const [agySidecar, setAgySidecar] = useState<AntigravitySidecarStatus | null>(null);
  const [cursorQuota, setCursorQuota] = useState<CursorQuotaResult | null>(null);
  const [activeProvider, setActiveProvider] = useState<ProviderId>("antigravity");
  const [activePoolIdx, setActivePoolIdx] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [calOpen, setCalOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [agyModalOpen, setAgyModalOpen] = useState(false);
  const [cursorModalOpen, setCursorModalOpen] = useState(false);
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  const [fireworkNonce, setFireworkNonce] = useState(0);
  const [dialBoom, setDialBoom] = useState(false);
  const [toast, setToast] = useState<{ visible: boolean; title: string }>({
    visible: false,
    title: "",
  });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const coldStartSeededRef = useRef(false);
  const draggingWinRef = useRef<{ active: boolean; pointerId: number | null; raf: number }>({
    active: false,
    pointerId: null,
    raf: 0,
  });

  const lang = settings.language;
  const t = getMessages(lang);

  useEffect(() => {
    if (!isTauriRuntime()) {
      document.body.classList.add("browser-preview");
    }
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  // 30s 刷新一次倒计时文本
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const syncStateToCloud = useCallback(async (next: DesktopSettings) => {
    const base = next.apiBaseUrl.replace(/\/+$/, "");
    if (!base) return;
    try {
      await fetch(`${base}/api/state`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileKey: next.profileKey || "default",
          language: next.language,
          subscribedProviders: next.subscribedProviders,
          notifiedKeys: next.notifiedEventIds,
          poolOverrides: next.poolOverrides,
        }),
      });
    } catch {
      // 云端不可达时静默忽略，本地设置已持久化
    }
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<DesktopSettings>) => {
      setSettings((prev) => {
        const next: DesktopSettings = { ...prev, ...patch };
        void saveDesktopSettings(next).catch(console.error);
        if (
          patch.language !== undefined ||
          patch.subscribedProviders !== undefined ||
          patch.poolOverrides !== undefined ||
          patch.notifiedEventIds !== undefined
        ) {
          void syncStateToCloud(next);
        }
        return next;
      });
    },
    [syncStateToCloud]
  );

  const runLocalProbe = useCallback(
    async (
      customPaths: Partial<Record<LocalToolKey, string>>,
      claudePlan?: ClaudePlanTier
    ) => {
      const plan = claudePlan ?? settingsRef.current.claudePlanTier ?? "pro";
      const result = await probeLocalIdeUsage(customPaths, plan);
      setLocalUsage(result);
    },
    []
  );

  const runCursorRefresh = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride ?? settingsRef.current.cursorSessionToken ?? "";
    if (!token.trim()) {
      setCursorQuota(null);
      return null;
    }
    const res = await fetchCursorQuota(token);
    setCursorQuota(res);
    return res;
  }, []);

  const handleVerifyCursorToken = useCallback(
    async (rawToken: string): Promise<CursorQuotaResult> => {
      const res = await fetchCursorQuota(rawToken);
      setCursorQuota(res);
      if (res.ok) {
        updateSettings({ cursorSessionToken: rawToken.trim() });
      }
      return res;
    },
    [updateSettings]
  );

  const handleClearCursorToken = useCallback(() => {
    updateSettings({ cursorSessionToken: "" });
    setCursorQuota(null);
  }, [updateSettings]);

  const refreshAgySidecar = useCallback(async (): Promise<AntigravitySidecarStatus> => {
    const st = await getAntigravitySidecarStatus();
    setAgySidecar(st);
    if (st.synced && settingsRef.current.enableLocalLogs) {
      await runLocalProbe(settingsRef.current.customLogPaths, settingsRef.current.claudePlanTier);
    }
    return st;
  }, [runLocalProbe]);

  const handleInstallAgySidecar = useCallback(async (): Promise<AntigravitySidecarStatus> => {
    const st = await installAntigravitySidecar();
    setAgySidecar(st);
    if (settingsRef.current.enableLocalLogs) {
      await runLocalProbe(settingsRef.current.customLogPaths, settingsRef.current.claudePlanTier);
    }
    return st;
  }, [runLocalProbe]);

  const handleUninstallAgySidecar = useCallback(async (): Promise<AntigravitySidecarStatus> => {
    const st = await uninstallAntigravitySidecar();
    setAgySidecar(st);
    if (settingsRef.current.enableLocalLogs) {
      await runLocalProbe(settingsRef.current.customLogPaths, settingsRef.current.claudePlanTier);
    }
    return st;
  }, [runLocalProbe]);

  const triggerOfficialCelebration = useCallback(
    (providerId: ProviderId) => {
      const meta = PROVIDER_MAP[providerId];
      const current = settingsRef.current;
      const msg = getMessages(current.language);

      setActiveProvider(providerId);
      setActivePoolIdx(0);

      // 将该平台所有模型池推满 100%
      const nowIso = new Date().toISOString();
      const nextOverrides = { ...current.poolOverrides };
      for (const pool of meta.pools) {
        nextOverrides[poolOverrideKey(providerId, pool.id)] = {
          provider: providerId,
          poolId: pool.id,
          h5RemainingPct: 100,
          h5ResetAt: null,
          weeklyRemainingPct: 100,
          weeklyResetAt: null,
          updatedAt: nowIso,
        };
      }
      updateSettings({ poolOverrides: nextOverrides });

      setDialBoom(true);
      window.setTimeout(() => setDialBoom(false), 380);

      const title = msg.toastTitle(meta.shortName);
      setToast({ visible: true, title });
      window.setTimeout(() => setToast((prev) => ({ ...prev, visible: false })), 4200);

      if (current.enableFireworks) {
        setFireworkNonce((n) => n + 1);
      }
      if (current.enableSystemNotifications) {
        void sendNativeNotification(title, msg.toastSub);
      }
    },
    [updateSettings]
  );

  const fetchResets = useCallback(
    async (baseUrlOverride?: string) => {
      const current = settingsRef.current;
      const base = (baseUrlOverride ?? current.apiBaseUrl).replace(/\/+$/, "");
      if (!base) return;

      try {
        const res = await fetch(`${base}/api/resets`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as ResetsApiResponse;
        setResetsData(json);
        setOnline(true);

        // 收集所有已确认事件用于检测新官方全员重置
        const knownSet = new Set(current.notifiedEventIds);
        const allConfirmedKeys: string[] = [];
        let newlyResetProvider: ProviderId | null = null;

        for (const pid of current.subscribedProviders) {
          const snap = json.providers[pid];
          if (!snap) continue;
          for (const ev of snap.events) {
            if (ev.status !== "confirmed") continue;
            const key = `${pid}:${ev.id}`;
            allConfirmedKeys.push(key);
            if (!knownSet.has(key)) {
              if (coldStartSeededRef.current && current.onboardingCompleted) {
                newlyResetProvider = pid;
              }
              knownSet.add(key);
            }
          }
        }

        if (!coldStartSeededRef.current) {
          coldStartSeededRef.current = true;
          if (current.notifiedEventIds.length === 0 && allConfirmedKeys.length > 0) {
            updateSettings({
              notifiedEventIds: Array.from(knownSet).slice(-500),
            });
          }
        } else if (newlyResetProvider) {
          updateSettings({
            notifiedEventIds: Array.from(knownSet).slice(-500),
          });
          triggerOfficialCelebration(newlyResetProvider);
        }
      } catch {
        setOnline(false);
      }
    },
    [triggerOfficialCelebration, updateSettings]
  );

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    requestAnimationFrame(() => settingsButton.current?.focus());
  }, []);

  const handleSaveSettings = useCallback(
    async (next: DesktopSettings) => {
      await saveDesktopSettings(next);
      setSettings(next);
      settingsRef.current = next;
      void syncStateToCloud(next);
      if (next.enableLocalLogs) {
        void runLocalProbe(next.customLogPaths, next.claudePlanTier);
      }
      if (next.cursorSessionToken?.trim()) {
        void runCursorRefresh(next.cursorSessionToken);
      }
      void fetchResets(next.apiBaseUrl);
    },
    [fetchResets, runCursorRefresh, runLocalProbe, syncStateToCloud]
  );

  // 初始化加载设置 + 探测本地日志 + 拉取云端数据
  useEffect(() => {
    let active = true;
    void (async () => {
      const loaded = await loadDesktopSettings();
      if (!active) return;
      setSettings(loaded);
      settingsRef.current = loaded;
      setSettingsLoaded(true);
      if (loaded.subscribedProviders.length > 0) {
        setActiveProvider(loaded.subscribedProviders[0]);
      }
      if (loaded.enableLocalLogs) {
        await runLocalProbe(loaded.customLogPaths, loaded.claudePlanTier);
      }
      void getAntigravitySidecarStatus().then(setAgySidecar);
      if (loaded.cursorSessionToken?.trim()) {
        void runCursorRefresh(loaded.cursorSessionToken);
      }
      await fetchResets(loaded.apiBaseUrl);
    })();
    return () => {
      active = false;
    };
  }, [fetchResets, runCursorRefresh, runLocalProbe]);

  // 10 分钟云端轮询 + 30 秒本地热刷新 + 5 分钟 Cursor 直连刷新 + 窗口聚焦刷新 + 托盘右键刷新事件
  useEffect(() => {
    if (!settingsLoaded) return;
    const cloudTimer = window.setInterval(() => {
      void fetchResets();
    }, POLL_INTERVAL_MS);

    const localTimer = window.setInterval(() => {
      if (settingsRef.current.enableLocalLogs) {
        void runLocalProbe(settingsRef.current.customLogPaths);
      }
    }, LOCAL_PROBE_INTERVAL_MS);

    const cursorTimer = window.setInterval(() => {
      if (settingsRef.current.cursorSessionToken?.trim()) {
        void runCursorRefresh();
      }
    }, CURSOR_POLL_INTERVAL_MS);

    const handleWake = () => {
      if (document.visibilityState === "hidden") return;
      setNowMs(Date.now());
      if (settingsRef.current.enableLocalLogs) {
        void runLocalProbe(settingsRef.current.customLogPaths);
      }
      if (settingsRef.current.cursorSessionToken?.trim()) {
        void runCursorRefresh();
      }
    };
    window.addEventListener("focus", handleWake);
    document.addEventListener("visibilitychange", handleWake);

    let unlisten: (() => void) | undefined;
    void listenTrayRefresh(() => {
      void fetchResets();
      if (settingsRef.current.enableLocalLogs) {
        void runLocalProbe(settingsRef.current.customLogPaths);
      }
      if (settingsRef.current.cursorSessionToken?.trim()) {
        void runCursorRefresh();
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      clearInterval(cloudTimer);
      clearInterval(localTimer);
      clearInterval(cursorTimer);
      window.removeEventListener("focus", handleWake);
      document.removeEventListener("visibilitychange", handleWake);
      unlisten?.();
    };
  }, [fetchResets, runCursorRefresh, runLocalProbe, settingsLoaded]);

  // 按用户自定义排序过滤出已订阅平台，决定首页顶部 Tab 展示顺序
  const orderedSubscribedProviders = useMemo<ProviderId[]>(() => {
    const subSet = new Set(settings.subscribedProviders);
    const ordered = (settings.providerOrder ?? []).filter((id) => subSet.has(id));
    for (const id of settings.subscribedProviders) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered.length > 0 ? ordered : ["antigravity"];
  }, [settings.providerOrder, settings.subscribedProviders]);

  // 保证 activeProvider 始终在订阅列表内
  const safeProvider: ProviderId = orderedSubscribedProviders.includes(activeProvider)
    ? activeProvider
    : orderedSubscribedProviders[0] ?? "antigravity";

  const providerMeta = PROVIDER_MAP[safeProvider];
  // Cursor 按实际套餐类型与返回池子动态生成二级胶囊（企业/团队方案显示席位额度，未开启第二池时不显示空标签）
  const visiblePools = useMemo(() => {
    if (safeProvider !== "cursor") {
      return providerMeta.pools;
    }
    if (!cursorQuota?.ok) {
      return [
        {
          ...providerMeta.pools[0],
          name: { zh: "账单周期额度", en: "Billing Quota" },
        },
      ];
    }
    const mType = (cursorQuota.membershipType ?? "").toLowerCase();
    const isEnterprise = mType.includes("enterprise");
    const isTeam =
      isEnterprise ||
      mType.includes("team") ||
      mType.includes("business") ||
      cursorQuota.limitType === "team";

    const firstPool = {
      ...providerMeta.pools[0],
      name: isEnterprise
        ? { zh: "企业席位额度", en: "Enterprise Seat" }
        : isTeam
          ? { zh: "团队席位额度", en: "Team Seat Quota" }
          : { zh: "套餐内额度", en: "Plan Included" },
    };

    if (cursorQuota.teamOrOnDemand) {
      const secondPool = {
        ...providerMeta.pools[1],
        name:
          cursorQuota.teamBucketKind === "pooled"
            ? { zh: "团队共享池", en: "Team Shared Pool" }
            : { zh: "按量超额池", en: "On-Demand Pool" },
      };
      return [firstPool, secondPool];
    }
    return [firstPool];
  }, [cursorQuota, providerMeta.pools, safeProvider]);

  const safePoolIdx = activePoolIdx < visiblePools.length ? activePoolIdx : 0;
  const activePool = visiblePools[safePoolIdx];
  const providerSnap = resetsData?.providers[safeProvider];
  const providerEvents = providerSnap?.events ?? [];
  const hasPendingAnnouncement = providerEvents.some((e) => isPendingStatus(e.status));

  // 融合 L1 本地只读日志 + Cursor 本地直连账单 + L3 个人手动校准 / 官方重置状态
  const resolvedQuota = useMemo(() => {
    // Cursor 专属月度账单周期展示逻辑（兼容个人套餐与公司 Team/Enterprise 共享池）
    if (safeProvider === "cursor") {
      const cq = cursorQuota;
      const isTeamTab = activePool.id === "team";
      const planLabel = cq?.membershipType
        ? cq.membershipType.replace(/_/g, " ").toUpperCase()
        : "Cursor";

      if (cq?.ok) {
        const primaryBucket = isTeamTab ? cq.teamOrOnDemand : cq.individual;
        const secondaryBucket = isTeamTab ? cq.individual : cq.teamOrOnDemand;
        const hasDual = Boolean(
          primaryBucket?.remainingPct !== null &&
            primaryBucket?.remainingPct !== undefined &&
            secondaryBucket?.remainingPct !== null &&
            secondaryBucket?.remainingPct !== undefined
        );

        const outerPct = primaryBucket?.remainingPct ?? null;
        const innerPct = secondaryBucket?.remainingPct ?? null;
        const remUsd = formatCentsUsd(primaryBucket?.remainingCents);
        const limUsd = formatCentsUsd(primaryBucket?.limitCents);

        const balanceMain =
          remUsd && limUsd
            ? `${remUsd} / ${limUsd}`
            : primaryBucket?.usedRequests !== null &&
                primaryBucket?.usedRequests !== undefined &&
                primaryBucket?.maxRequests
              ? `${Math.max(0, primaryBucket.maxRequests - primaryBucket.usedRequests)} / ${primaryBucket.maxRequests}`
              : cq.isUnlimited && !isTeamTab
                ? t.cursorUnlimited
                : outerPct !== null
                  ? `${formatPctValue(outerPct)}%`
                  : t.cursorNotEnabled;

        const cycleClock = formatLocalResetClock(cq.billingCycleEnd, true);
        const secondaryPrefix = isTeamTab
          ? t.seatPoolPrefix
          : cq.teamBucketKind === "pooled"
            ? t.teamPoolPrefix
            : t.onDemandPrefix;
        const innerLegend = isTeamTab
          ? t.legBillingOuter
          : cq.teamBucketKind === "pooled"
            ? t.legBillingInnerTeam
            : t.legBillingInnerOd;

        return {
          accuracy: (outerPct !== null ? "exact" : "unlinked") as QuotaAccuracy,
          sourceLabel: t.cursorSourceLive(planLabel),
          h5Pct: outerPct,
          weeklyPct: innerPct,
          showInnerRing: hasDual,
          primaryTitle: isTeamTab ? t.midTitleTeamBilling : t.midTitleBilling,
          secondaryPrefix,
          outerLegend: isTeamTab
            ? cq.teamBucketKind === "pooled"
              ? t.legBillingInnerTeam
              : t.legBillingInnerOd
            : t.legBillingOuter,
          innerLegend,
          singleLegend: t.legBillingOnly,
          leftCardLabel: t.lblBillingQuota,
          rightCardLabel: t.lblBillingReset,
          h5PctText: outerPct === null ? "--" : `${formatPctValue(outerPct)}%`,
          weeklyPctText:
            cq.billingCycleEnd ? formatLocalResetClock(cq.billingCycleEnd, true) ?? "--" : "--",
          h5ResetText: balanceMain,
          h5SubText: t.cursorPlanSub(planLabel),
          wkResetText:
            formatRemainingDuration(cq.billingCycleEnd, lang, nowMs) ?? t.unlinkedShort,
          wkSubText: cycleClock ? t.resetsAt(cycleClock) : t.cursorNeedSetup,
        };
      }

      const isExpired = cq?.status === "auth_expired";
      return {
        accuracy: "unlinked" as QuotaAccuracy,
        sourceLabel: isExpired ? t.cursorSourceExpired : t.cursorSourceUnconfigured,
        h5Pct: null,
        weeklyPct: null,
        showInnerRing: false,
        primaryTitle: isTeamTab ? t.midTitleTeamBilling : t.midTitleBilling,
        secondaryPrefix: undefined,
        outerLegend: undefined,
        innerLegend: undefined,
        singleLegend: t.legBillingOnly,
        leftCardLabel: t.lblBillingQuota,
        rightCardLabel: t.lblBillingReset,
        h5PctText: "--",
        weeklyPctText: "--",
        h5ResetText: isExpired ? t.cursorGuideBadgeExpired : t.unlinkedShort,
        h5SubText: isExpired ? t.cursorExpiredSub : t.cursorNeedSetup,
        wkResetText: t.unlinkedShort,
        wkSubText: isExpired ? t.cursorExpiredSub : t.cursorNeedSetup,
      };
    }

    const ovKey = poolOverrideKey(safeProvider, activePool.id);
    const manual = settings.poolOverrides[ovKey];
    const local = settings.enableLocalLogs
      ? localUsage.find(
          (u) => u.provider === safeProvider && u.detected && u.accuracy !== "unlinked"
        )
      : undefined;
    const poolLocal = local?.pools?.[activePool.id];
    const effectiveLocal = poolLocal ?? local;

    const manualTs = manual?.updatedAt ? new Date(manual.updatedAt).getTime() : 0;
    const localLastIso = poolLocal?.lastEventAt ?? local?.lastEventAt ?? null;
    const localTs = localLastIso ? new Date(localLastIso).getTime() : 0;
    const hasLocalPct = Boolean(
      effectiveLocal &&
        (effectiveLocal.h5RemainingPct !== null ||
          effectiveLocal.weeklyRemainingPct !== null)
    );
    const useLocal = Boolean(hasLocalPct && localTs >= manualTs);
    const useManual = Boolean(!useLocal && manual);

    let accuracy: QuotaAccuracy = "unlinked";
    let sourceLabel: string = t.sourceUnlinkedBadge;

    if (useLocal && local) {
      accuracy = local.accuracy === "estimated" ? "estimated" : "exact";
      if (safeProvider === "antigravity") {
        // Sidecar 每 25s 刷新一次，超过 3 分钟未更新说明同步进程尚未启动/已暂停，明确提示用户
        const staleMins = localTs > 0 ? Math.floor((nowMs - localTs) / 60_000) : 0;
        if (staleMins >= 3) {
          accuracy = "estimated";
          sourceLabel = t.agyStaleWarn(staleMins);
        } else {
          sourceLabel = t.sourceExactAgy;
        }
      } else if (safeProvider === "codex") {
        sourceLabel = t.sourceExactCodex;
      } else if (safeProvider === "claude") {
        const plan = local.diagnostics?.detectedPlan ?? "Pro";
        sourceLabel = t.sourceEstimatedClaude(plan);
      }
    } else if (useManual) {
      accuracy = "manual";
      sourceLabel = t.sourceManualBadge;
    }

    const h5Pct: number | null = useLocal
      ? effectiveLocal?.h5RemainingPct !== null &&
        effectiveLocal?.h5RemainingPct !== undefined
        ? clampPct(effectiveLocal.h5RemainingPct)
        : null
      : useManual
        ? clampPct(manual!.h5RemainingPct)
        : null;

    const weeklyPct: number | null = useLocal
      ? effectiveLocal?.weeklyRemainingPct !== null &&
        effectiveLocal?.weeklyRemainingPct !== undefined
        ? clampPct(effectiveLocal.weeklyRemainingPct)
        : null
      : useManual
        ? clampPct(manual!.weeklyRemainingPct)
        : null;

    const h5ResetAt = useLocal
      ? (effectiveLocal?.h5ResetAt ?? null)
      : useManual
        ? (manual?.h5ResetAt ?? null)
        : null;
    const weeklyResetAt = useLocal
      ? (effectiveLocal?.weeklyResetAt ?? null)
      : useManual
        ? (manual?.weeklyResetAt ?? null)
        : null;

    const h5Clock = formatLocalResetClock(h5ResetAt, false);
    const wkClock = formatLocalResetClock(weeklyResetAt, true);
    const pctPrefix = accuracy === "estimated" ? "~" : "";

    return {
      accuracy,
      sourceLabel,
      h5Pct,
      weeklyPct,
      showInnerRing: undefined,
      primaryTitle: undefined,
      secondaryPrefix: undefined,
      outerLegend: undefined,
      innerLegend: undefined,
      singleLegend: undefined,
      leftCardLabel: t.lblH5,
      rightCardLabel: t.lblWk,
      h5PctText: h5Pct === null ? "--" : `${pctPrefix}${formatPctValue(h5Pct)}%`,
      weeklyPctText:
        weeklyPct === null ? "--" : `${pctPrefix}${formatPctValue(weeklyPct)}%`,
      h5ResetText: activePool.has5hWindow
        ? formatRemainingDuration(h5ResetAt, lang, nowMs) ??
          (accuracy === "unlinked" ? t.unlinkedShort : t.readyFull)
        : t.weeklyShared,
      h5SubText: activePool.has5hWindow
        ? h5Clock
          ? t.resetsAt(h5Clock)
          : t.clickCalibrate
        : t.no5hCap,
      wkResetText:
        formatRemainingDuration(weeklyResetAt, lang, nowMs) ??
        (accuracy === "unlinked" ? t.unlinkedShort : t.readyFull),
      wkSubText: wkClock ? t.resetsAt(wkClock) : t.clickCalibrate,
    };
  }, [
    activePool.has5hWindow,
    activePool.id,
    cursorQuota,
    lang,
    localUsage,
    nowMs,
    safeProvider,
    settings.enableLocalLogs,
    settings.poolOverrides,
    t,
  ]);

  const codexLocal = safeProvider === "codex" && resolvedQuota.accuracy === "exact";
  const weeklyOnly = codexLocal && resolvedQuota.h5Pct === null;
  const shortOnly = codexLocal && resolvedQuota.weeklyPct === null;
  const poolName = weeklyOnly ? t.lblWk : shortOnly ? t.lblH5 : activePool.name[lang];

  const handleSaveCalibration = (ov: PoolOverride) => {
    const key = poolOverrideKey(ov.provider, ov.poolId);
    updateSettings({
      poolOverrides: { ...settings.poolOverrides, [key]: ov },
    });
  };

  return (
    <div className="app-frame">
      <div className="island">
        <div style={{ display: "contents" }} inert={settingsOpen}>
        <FireworksCanvas burstNonce={fireworkNonce} enabled={settings.enableFireworks} />

        {/* 官方突发重置庆祝 Toast */}
        <div className={`sys-toast ${toast.visible ? "show" : ""}`}>
          <div className="toast-ico">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#fff"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
            </svg>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>{toast.title}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.75)", marginTop: 2 }}>
              {t.toastSub}
            </div>
          </div>
          <button
            type="button"
            className="pill-sm"
            onClick={() => setToast((prev) => ({ ...prev, visible: false }))}
          >
            {t.toastOk}
          </button>
        </div>

        {/* 顶栏：基于 Pointer Capture + OS 物理鼠标坐标驱动的跨平台无边框窗口拖拽 */}
        <div
          className="top-bar"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if ((e.target as HTMLElement).closest("button")) return;
            if (!isTauriRuntime()) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingWinRef.current.active = true;
            draggingWinRef.current.pointerId = e.pointerId;
            void beginWindowDrag();
          }}
          onPointerMove={(e) => {
            const st = draggingWinRef.current;
            if (!st.active || st.pointerId !== e.pointerId) return;
            if (st.raf) return;
            st.raf = window.requestAnimationFrame(() => {
              draggingWinRef.current.raf = 0;
              if (draggingWinRef.current.active) {
                updateWindowDrag();
              }
            });
          }}
          onPointerUp={(e) => {
            const st = draggingWinRef.current;
            if (!st.active || st.pointerId !== e.pointerId) return;
            st.active = false;
            st.pointerId = null;
            if (st.raf) {
              window.cancelAnimationFrame(st.raf);
              st.raf = 0;
            }
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            endWindowDrag();
          }}
          onPointerCancel={(e) => {
            const st = draggingWinRef.current;
            if (!st.active) return;
            st.active = false;
            st.pointerId = null;
            if (st.raf) {
              window.cancelAnimationFrame(st.raf);
              st.raf = 0;
            }
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            endWindowDrag();
          }}
        >
          <div className="brand-mark">
            <span className={`live-dot ${online ? "" : "offline"}`} />
            <span>{APP_NAME}</span>
          </div>
          <div className="icon-group">
            <button
              type="button"
              className="icon-btn"
              title={t.tipCal}
              aria-label={t.tipCal}
              onClick={() => {
                setCalibrateOpen(false);
                setCalOpen((v) => !v);
              }}
            >
              <svg viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="17" rx="3" />
                <path d="M8 2v4M16 2v4M3 10h18" />
                <circle cx="9" cy="15" r="1" fill="currentColor" stroke="none" />
                <circle cx="15" cy="15" r="1" fill="currentColor" stroke="none" />
              </svg>
              <span className={`cal-badge ${hasPendingAnnouncement ? "warn" : ""}`} />
            </button>

            <button
              type="button"
              className="icon-btn"
              ref={settingsButton}
              title={t.tipSet}
              aria-label={t.tipSet}
              onClick={() => {
                setCalOpen(false);
                setCalibrateOpen(false);
                setSettingsOpen(true);
              }}
            >
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="3.2" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <MinimizeButton label={t.minimize} />
          </div>
        </div>

        {/* 独立通栏平台切换胶囊（按自定义顺序展示已勾选平台） */}
        <div className="brand-bar">
          <div
            className={`brand-sel ${orderedSubscribedProviders.length >= 5 ? "compact" : ""}`}
            role="tablist"
          >
            {orderedSubscribedProviders.map((pid) => (
              <button
                key={pid}
                type="button"
                role="tab"
                aria-selected={pid === safeProvider}
                className={pid === safeProvider ? "active" : ""}
                onClick={() => {
                  setActiveProvider(pid);
                  setActivePoolIdx(0);
                }}
              >
                {PROVIDER_MAP[pid].shortName}
              </button>
            ))}
          </div>
        </div>

        {/* 二级模型池胶囊 */}
        <div className="pool-row">
          {visiblePools.map((pool, idx) => (
            <button
              key={pool.id}
              type="button"
              className={`pool-pill ${idx === safePoolIdx ? "active" : ""}`}
              onClick={() => setActivePoolIdx(idx)}
            >
              {idx === safePoolIdx ? poolName : pool.name[lang]}
            </button>
          ))}
        </div>

        {/* 中央 3D 光学精密双轨表盘 */}
        <OpticalDualDial
          h5Pct={resolvedQuota.h5Pct}
          weeklyPct={resolvedQuota.weeklyPct}
          accuracy={resolvedQuota.accuracy}
          sourceLabel={resolvedQuota.sourceLabel}
          has5hWindow={activePool.has5hWindow && !weeklyOnly}
          showInnerRing={shortOnly ? false : resolvedQuota.showInnerRing}
          primaryTitle={resolvedQuota.primaryTitle}
          secondaryPrefix={resolvedQuota.secondaryPrefix}
          outerLegend={resolvedQuota.outerLegend}
          innerLegend={resolvedQuota.innerLegend}
          singleLegend={shortOnly ? t.lblH5 : resolvedQuota.singleLegend}
          lang={lang}
          boom={dialBoom}
        />

        {/* 底部对称双窗口卡片（Cursor/未安装 Antigravity 点击直达配置向导，其余点击进入手动校准） */}
        <div className="duo" style={weeklyOnly || shortOnly ? { gridTemplateColumns: "1fr" } : undefined}>
          <button
            hidden={weeklyOnly}
            type="button"
            className="stat-glass"
            onClick={() => {
              setCalOpen(false);
              if (safeProvider === "cursor") {
                setCursorModalOpen(true);
              } else if (safeProvider === "antigravity" && resolvedQuota.accuracy === "unlinked") {
                setAgyModalOpen(true);
              } else {
                setCalibrateOpen(true);
              }
            }}
          >
            <div className="sk">
              <span>{resolvedQuota.leftCardLabel}</span>
              <span className="mono">{resolvedQuota.h5PctText}</span>
            </div>
            <div className="sv mono">{resolvedQuota.h5ResetText}</div>
            <div className="ssub">
              {safeProvider === "antigravity" && resolvedQuota.accuracy === "unlinked"
                ? t.agyNeedSetup
                : resolvedQuota.h5SubText}
            </div>
          </button>

          <button
            hidden={shortOnly}
            type="button"
            className="stat-glass"
            onClick={() => {
              setCalOpen(false);
              if (safeProvider === "cursor") {
                setCursorModalOpen(true);
              } else if (safeProvider === "antigravity" && resolvedQuota.accuracy === "unlinked") {
                setAgyModalOpen(true);
              } else {
                setCalibrateOpen(true);
              }
            }}
          >
            <div className="sk">
              <span>{resolvedQuota.rightCardLabel}</span>
              <span className="mono" style={{ color: "var(--inner-accent)" }}>
                {resolvedQuota.weeklyPctText}
              </span>
            </div>
            <div className="sv mono" style={{ color: "var(--inner-accent)" }}>
              {resolvedQuota.wkResetText}
            </div>
            <div className="ssub">
              {safeProvider === "antigravity" && resolvedQuota.accuracy === "unlinked"
                ? t.agyNeedSetup
                : resolvedQuota.wkSubText}
            </div>
          </button>
        </div>

        {/* 底部重置月历抽屉 */}
        <CalendarSheet
          open={calOpen}
          onClose={() => setCalOpen(false)}
          events={providerEvents}
          lang={lang}
        />

        {/* 快速窗口校准抽屉 */}
        <CalibrateModal
          open={calibrateOpen}
          provider={safeProvider}
          poolId={activePool.id}
          poolName={poolName}
          has5hWindow={activePool.has5hWindow && !weeklyOnly}
          initialH5Pct={resolvedQuota.h5Pct ?? 100}
          initialWeeklyPct={resolvedQuota.weeklyPct ?? 100}
          lang={lang}
          onSave={handleSaveCalibration}
          onClose={() => setCalibrateOpen(false)}
        />

        </div>

        {/* 设置抽屉（草稿态 + 取消/保存双按钮） */}
        <SettingsDrawer
          open={settingsOpen}
          covered={agyModalOpen || cursorModalOpen}
          settings={settings}
          localUsage={localUsage}
          agySidecar={agySidecar}
          cursorQuota={cursorQuota}
          onSave={handleSaveSettings}
          onOpenAntigravitySetup={() => setAgyModalOpen(true)}
          onOpenCursorSetup={() => setCursorModalOpen(true)}
          onRerunOnboarding={() => {
            setSettingsOpen(false);
            updateSettings({ onboardingCompleted: false });
          }}
          onClose={closeSettings}
        />

        {/* 首次启动 2 步轻量引导页面 */}
        <OnboardingFlow
          open={settingsLoaded && !settings.onboardingCompleted}
          settings={settings}
          localUsage={localUsage}
          agySidecar={agySidecar}
          cursorQuota={cursorQuota}
          onUpdate={updateSettings}
          onReprobe={runLocalProbe}
          onOpenAntigravitySetup={() => setAgyModalOpen(true)}
          onOpenCursorSetup={() => setCursorModalOpen(true)}
          onComplete={() => {
            updateSettings({ onboardingCompleted: true });
            void fetchResets(settings.apiBaseUrl);
          }}
        />

        {/* Antigravity 自研官方 Sidecar 一键安装弹窗 */}
        <AntigravitySetupModal
          open={agyModalOpen}
          status={agySidecar}
          lang={lang}
          onInstall={handleInstallAgySidecar}
          onUninstall={handleUninstallAgySidecar}
          onRefresh={refreshAgySidecar}
          onClose={() => setAgyModalOpen(false)}
        />

        {/* Cursor 3 步配置引导弹窗（覆盖在设置/引导页之上） */}
        <CursorSetupModal
          open={cursorModalOpen}
          token={settings.cursorSessionToken}
          cursorQuota={cursorQuota}
          lang={lang}
          onVerifyAndSave={handleVerifyCursorToken}
          onClear={handleClearCursorToken}
          onClose={() => setCursorModalOpen(false)}
        />
      </div>
    </div>
  );
}

export default App;
