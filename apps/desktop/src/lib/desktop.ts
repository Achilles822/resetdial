import { invoke } from "@tauri-apps/api/core";
import {
  DEFAULT_DESKTOP_SETTINGS,
  PROVIDER_IDS,
  type AntigravitySidecarStatus,
  type ClaudePlanTier,
  type CursorQuotaResult,
  type DesktopSettings,
  type LocalToolKey,
  type LocalToolUsage,
  type ProviderId,
} from "@reset-monitor/shared";

const LOCAL_STORAGE_KEY = "resetpulse_desktop_settings_v1";

function sanitizeLoadedSettings(raw: Partial<DesktopSettings>): DesktopSettings {
  const merged: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS, ...raw };
  const validSet = new Set<string>(PROVIDER_IDS);

  // 规范化 4 个平台的排序数组：去重、过滤非法项，并补齐缺省平台
  const seenOrder = new Set<ProviderId>();
  const normalizedOrder: ProviderId[] = [];
  for (const id of merged.providerOrder ?? []) {
    if (validSet.has(id) && !seenOrder.has(id)) {
      seenOrder.add(id);
      normalizedOrder.push(id);
    }
  }
  for (const id of PROVIDER_IDS) {
    if (!seenOrder.has(id)) {
      seenOrder.add(id);
      normalizedOrder.push(id);
    }
  }
  merged.providerOrder = normalizedOrder;

  const filteredSet = new Set(
    (merged.subscribedProviders ?? []).filter((id): id is ProviderId => validSet.has(id))
  );
  const orderedSubscribed = normalizedOrder.filter((id) => filteredSet.has(id));
  merged.subscribedProviders =
    orderedSubscribed.length > 0
      ? orderedSubscribed
      : [...DEFAULT_DESKTOP_SETTINGS.subscribedProviders];

  // 生产包自动把早期本地开发残留地址迁移至线上 Vercel 后端
  const rawBase = (merged.apiBaseUrl ?? "").trim().replace(/\/+$/, "");
  if (
    !import.meta.env.DEV &&
    (!rawBase || rawBase === "http://localhost:3100" || rawBase === "http://127.0.0.1:3100")
  ) {
    merged.apiBaseUrl = DEFAULT_DESKTOP_SETTINGS.apiBaseUrl;
  }

  return merged;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function loadDesktopSettings(): Promise<DesktopSettings> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const raw = await invoke<Partial<DesktopSettings> | null>("load_settings");
      if (raw) {
        return sanitizeLoadedSettings(raw);
      }
    } catch (err) {
      console.warn("[desktop] load_settings failed, falling back:", err);
    }
  } else {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        return sanitizeLoadedSettings(JSON.parse(saved) as Partial<DesktopSettings>);
      }
    } catch {
      // ignore parse error
    }
  }
  return { ...DEFAULT_DESKTOP_SETTINGS };
}

export async function saveDesktopSettings(
  settings: DesktopSettings
): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_settings", { value: settings });
      return;
    } catch (err) {
      console.warn("[desktop] save_settings failed:", err);
    }
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export async function probeLocalIdeUsage(
  customPaths: Partial<Record<LocalToolKey, string>>,
  claudePlan: ClaudePlanTier = "pro"
): Promise<LocalToolUsage[]> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const cleaned: Record<string, string> = {};
      if (customPaths.antigravity?.trim()) cleaned.antigravity = customPaths.antigravity.trim();
      if (customPaths.codex?.trim()) cleaned.codex = customPaths.codex.trim();
      if (customPaths.claude?.trim()) cleaned.claude = customPaths.claude.trim();
      return await invoke<LocalToolUsage[]>("probe_local_ide_usage", {
        customPaths: cleaned,
        claudePlan,
      });
    } catch (err) {
      console.warn("[desktop] probe_local_ide_usage failed:", err);
    }
  }
  return [
    {
      provider: "antigravity",
      toolName: "Antigravity",
      detected: false,
      accuracy: "unlinked",
      resolvedPath: null,
      pathSource: "none",
      h5RemainingPct: null,
      h5ResetAt: null,
      weeklyRemainingPct: null,
      weeklyResetAt: null,
      tokens5h: 0,
      tokensWeekly: 0,
      filesScanned: 0,
      lastEventAt: null,
      pools: {},
    },
    {
      provider: "codex",
      toolName: "Codex CLI",
      detected: false,
      accuracy: "unlinked",
      resolvedPath: null,
      pathSource: "none",
      h5RemainingPct: null,
      h5ResetAt: null,
      weeklyRemainingPct: null,
      weeklyResetAt: null,
      tokens5h: 0,
      tokensWeekly: 0,
      filesScanned: 0,
      lastEventAt: null,
      pools: {},
    },
    {
      provider: "claude",
      toolName: "Claude Code",
      detected: false,
      accuracy: "unlinked",
      resolvedPath: null,
      pathSource: "none",
      h5RemainingPct: null,
      h5ResetAt: null,
      weeklyRemainingPct: null,
      weeklyResetAt: null,
      tokens5h: 0,
      tokensWeekly: 0,
      filesScanned: 0,
      lastEventAt: null,
      pools: {},
    },
  ];
}

export async function fetchCursorQuota(
  sessionToken: string
): Promise<CursorQuotaResult> {
  if (!sessionToken.trim()) {
    return {
      ok: false,
      status: "unconfigured",
      membershipType: null,
      limitType: null,
      isUnlimited: false,
      billingCycleStart: null,
      billingCycleEnd: null,
      individual: null,
      teamOrOnDemand: null,
      teamBucketKind: "none",
      displayMessage: null,
      errorMessage: "WorkosCursorSessionToken not configured",
      fetchedAt: new Date().toISOString(),
    };
  }
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      return await invoke<CursorQuotaResult>("fetch_cursor_quota", {
        sessionToken,
      });
    } catch (err) {
      return {
        ok: false,
        status: "error",
        membershipType: null,
        limitType: null,
        isUnlimited: false,
        billingCycleStart: null,
        billingCycleEnd: null,
        individual: null,
        teamOrOnDemand: null,
        teamBucketKind: "none",
        displayMessage: null,
        errorMessage: String(err),
        fetchedAt: new Date().toISOString(),
      };
    }
  }
  return {
    ok: false,
    status: "error",
    membershipType: null,
    limitType: null,
    isUnlimited: false,
    billingCycleStart: null,
    billingCycleEnd: null,
    individual: null,
    teamOrOnDemand: null,
    teamBucketKind: "none",
    displayMessage: null,
    errorMessage: "Cursor direct HTTP fetch requires desktop runtime",
    fetchedAt: new Date().toISOString(),
  };
}

export async function getAntigravitySidecarStatus(): Promise<AntigravitySidecarStatus> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      return await invoke<AntigravitySidecarStatus>("get_antigravity_sidecar_status");
    } catch (err) {
      console.warn("[desktop] get_antigravity_sidecar_status failed:", err);
    }
  }
  return {
    installed: false,
    synced: false,
    sidecarDir: null,
    quotaFile: null,
    lastUpdatedAt: null,
    tierName: null,
    nodeAvailable: false,
  };
}

export async function installAntigravitySidecar(): Promise<AntigravitySidecarStatus> {
  if (!isTauriRuntime()) {
    throw new Error("Sidecar installation requires desktop runtime");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke<AntigravitySidecarStatus>("install_antigravity_sidecar");
}

export async function uninstallAntigravitySidecar(): Promise<AntigravitySidecarStatus> {
  if (!isTauriRuntime()) {
    throw new Error("Sidecar removal requires desktop runtime");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke<AntigravitySidecarStatus>("uninstall_antigravity_sidecar");
}

export async function pickDirectoryDialog(title: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    return window.prompt(title) || null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const { open } = await import("@tauri-apps/plugin-dialog");
  try {
    await invoke("set_blur_hide_locked", { locked: true });
    const selected = await open({ directory: true, multiple: false, title });
    return typeof selected === "string" ? selected : null;
  } finally {
    await invoke("set_blur_hide_locked", { locked: false });
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isTauriRuntime()) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function sendNativeNotification(
  title: string,
  body: string
): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const notif = await import("@tauri-apps/plugin-notification");
      let granted = await notif.isPermissionGranted();
      if (!granted) {
        const perm = await notif.requestPermission();
        granted = perm === "granted";
      }
      if (granted) {
        notif.sendNotification({ title, body });
      }
    } catch (err) {
      console.warn("[desktop] notification failed:", err);
    }
    return;
  }
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}

export function startWindowDragging(): void {
  if (!isTauriRuntime()) return;
  void invoke("start_window_drag").catch((err) => {
    console.warn("[desktop] start_window_drag failed:", err);
  });
}

export async function beginWindowDrag(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    await invoke("begin_window_drag");
    return true;
  } catch (err) {
    console.warn("[desktop] begin_window_drag failed:", err);
    return false;
  }
}

export function updateWindowDrag(): void {
  if (!isTauriRuntime()) return;
  void invoke("update_window_drag").catch(() => {});
}

export function endWindowDrag(): void {
  if (!isTauriRuntime()) return;
  void invoke("end_window_drag").catch(() => {});
}

export async function listenTrayRefresh(onRefresh: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { listen } = await import("@tauri-apps/api/event");
    return await listen("resetdial://refresh", onRefresh);
  } catch {
    return () => {};
  }
}
