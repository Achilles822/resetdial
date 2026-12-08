import type {
  DesktopSettings,
  ProviderId,
  ProviderMeta,
  ResetEventItem,
} from "./types";

export const APP_NAME = "ResetDial";
export const GITHUB_REPO_URL = "https://github.com/Achilles822/resetdial";

export const PROVIDERS: ProviderMeta[] = [
  {
    id: "antigravity",
    name: "Antigravity",
    shortName: "Antigravity",
    vendor: "Google",
    upstreamSlug: "antigravity-resets",
    description: {
      zh: "Gemini 与 Claude/GPT 双池额度及官方刷新公告",
      en: "Gemini & Claude/GPT split pools + official refreshes",
    },
    supportsLocalLogs: true,
    pools: [
      {
        id: "gemini",
        name: { zh: "Gemini 模型", en: "Gemini Models" },
        has5hWindow: true,
        default5hHours: 5,
        defaultWeeklyDays: 7,
      },
      {
        id: "claude-gpt",
        name: { zh: "Claude & GPT 模型", en: "Claude & GPT" },
        has5hWindow: true,
        default5hHours: 5,
        defaultWeeklyDays: 7,
      },
    ],
  },
  {
    id: "codex",
    name: "OpenAI Codex",
    shortName: "Codex",
    vendor: "OpenAI",
    upstreamSlug: "codex-resets",
    description: {
      zh: "5h + 周共享计算池、全员重置与 Banked 重置卡",
      en: "5h + weekly pool, global resets & banked credits",
    },
    supportsLocalLogs: true,
    pools: [
      {
        id: "shared",
        name: { zh: "共享计算池 (5h + 周)", en: "Shared Compute Pool" },
        has5hWindow: true,
        default5hHours: 5,
        defaultWeeklyDays: 7,
      },
    ],
  },
  {
    id: "claude",
    name: "Anthropic Claude",
    shortName: "Claude",
    vendor: "Anthropic",
    upstreamSlug: "claude-resets",
    description: {
      zh: "Pro / Max 5h 滚动窗口、周上限与补偿重置公告",
      en: "Pro/Max 5h rolling window, weekly cap & bonus resets",
    },
    supportsLocalLogs: true,
    pools: [
      {
        id: "sonnet",
        name: { zh: "Sonnet 常规池", en: "Sonnet Standard" },
        has5hWindow: true,
        default5hHours: 5,
        defaultWeeklyDays: 7,
      },
      {
        id: "opus",
        name: { zh: "Opus 高算力", en: "Opus Heavy" },
        has5hWindow: true,
        default5hHours: 5,
        defaultWeeklyDays: 7,
      },
    ],
  },
  {
    id: "cursor",
    name: "Cursor",
    shortName: "Cursor",
    vendor: "Anysphere",
    upstreamSlug: "",
    description: {
      zh: "个人套餐与公司团队共享额度 + 账单周期重置",
      en: "Personal & team/enterprise seat quota + billing cycle",
    },
    supportsLocalLogs: false,
    pools: [
      {
        id: "plan",
        name: { zh: "个人 / 套餐额度", en: "Seat / Plan" },
        has5hWindow: false,
        ringMode: "billing-cycle",
        default5hHours: 0,
        defaultWeeklyDays: 30,
      },
      {
        id: "team",
        name: { zh: "团队共享 / 按量池", en: "Team / On-Demand" },
        has5hWindow: false,
        ringMode: "billing-cycle",
        default5hHours: 0,
        defaultWeeklyDays: 30,
      },
    ],
  },
];

export const PROVIDER_IDS: ProviderId[] = PROVIDERS.map((p) => p.id);

export const PROVIDER_MAP: Record<ProviderId, ProviderMeta> = Object.fromEntries(
  PROVIDERS.map((p) => [p.id, p])
) as Record<ProviderId, ProviderMeta>;

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  onboardingCompleted: false,
  language: "zh",
  subscribedProviders: ["antigravity", "codex", "claude"],
  providerOrder: [...PROVIDER_IDS],
  enableSystemNotifications: true,
  enableFireworks: true,
  enableLocalLogs: true,
  claudePlanTier: "pro",
  customLogPaths: {},
  cursorSessionToken: "",
  apiBaseUrl: "https://resetdial.emptyset.site",
  profileKey: "default",
  notifiedEventIds: [],
  poolOverrides: {},
};

export function poolOverrideKey(provider: ProviderId, poolId: string): string {
  return `${provider}:${poolId}`;
}

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function formatPctValue(value: number): string {
  const clamped = clampPct(value);
  const roundedInt = Math.round(clamped);
  if (Math.abs(clamped - roundedInt) < 0.05) {
    return String(roundedInt);
  }
  return clamped.toFixed(1);
}

export function formatCentsUsd(cents: number | null | undefined): string | null {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return null;
  }
  const dollars = cents / 100;
  const isWhole = Math.abs(dollars - Math.round(dollars)) < 0.005;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(dollars);
}

export function formatLocalResetClock(
  iso: string | null | undefined,
  includeDate = false
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    ...(includeDate ? { month: "2-digit", day: "2-digit" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatBeijingTime(iso: string | null | undefined): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatBeijingDateKey(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

export function getEventDateKey(ev: ResetEventItem): string {
  if (ev.occurredOn && /^\d{4}-\d{2}-\d{2}$/.test(ev.occurredOn)) {
    return ev.occurredOn;
  }
  return formatBeijingDateKey(
    ev.confirmedAt ?? ev.schedule?.from ?? ev.updatedAt ?? ev.createdAt
  );
}

export function isPendingStatus(status: string): boolean {
  return status === "announced" || status === "in_progress" || status === "pending";
}

export function formatRemainingDuration(
  resetAtIso: string | null | undefined,
  lang: "zh" | "en",
  nowMs = Date.now()
): string | null {
  if (!resetAtIso) return null;
  const target = new Date(resetAtIso).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - nowMs;
  if (diffMs <= 0) {
    return lang === "zh" ? "即将刷新" : "Resetting now";
  }
  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return lang === "zh" ? `${days}天${hours}小时` : `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return lang === "zh" ? `${hours}小时${mins}分` : `${hours}h ${mins}m`;
  }
  return lang === "zh" ? `${mins}分钟` : `${mins}m`;
}
