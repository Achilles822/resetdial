export type ProviderId = "antigravity" | "codex" | "claude" | "cursor";

export type AppLanguage = "zh" | "en";

export interface LocalizedText {
  zh: string;
  en: string;
}

export type PoolRingMode = "dual-5h-weekly" | "single-weekly" | "billing-cycle";

export interface ModelPoolDef {
  id: string;
  name: LocalizedText;
  has5hWindow: boolean;
  ringMode?: PoolRingMode;
  default5hHours: number;
  defaultWeeklyDays: number;
}

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  shortName: string;
  vendor: string;
  upstreamSlug: string;
  description: LocalizedText;
  supportsLocalLogs: boolean;
  pools: ModelPoolDef[];
}

export interface PostContextItem {
  id: string;
  author: string;
  relation: "quote" | "reply" | string;
  text: string;
  originalText: string;
  url: string;
}

export interface ResetSourcePost {
  id: string;
  author: string;
  publishedAt: string;
  stage?: string;
  kind?: string;
  text: string;
  originalText: string;
  fullText?: string;
  fullOriginalText?: string;
  context: PostContextItem[];
  url: string;
}

export interface ResetSchedule {
  precision: string;
  from: string | null;
  through: string | null;
  label: string | null;
}

export interface ResetEventItem {
  id: string;
  provider: ProviderId;
  type: "direct_reset" | "reset_credit" | string;
  label: string;
  displayLabel: string;
  status: "announced" | "in_progress" | "confirmed" | string;
  title: string;
  scope: string;
  audienceZh: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  occurredOn: string | null;
  schedule: ResetSchedule | null;
  posts: ResetSourcePost[];
  url: string;
}

export interface MonitorHealth {
  status: string;
  lastAttemptAt: string | null;
  lastCollectedAt: string | null;
  lastVerifiedAt: string | null;
  pendingCount: number;
}

export interface ProviderSnapshot {
  provider: ProviderId;
  checkedAt: string | null;
  syncedAt: string;
  historyFrom: string | null;
  count: number;
  monitor: MonitorHealth | null;
  events: ResetEventItem[];
  activities: ResetSourcePost[];
}

export interface ResetsApiResponse {
  storage: "neon" | "memory";
  syncedAt: string;
  providers: Record<ProviderId, ProviderSnapshot>;
}

/** 用户针对某模型池的手动校准 / 个人窗口记录 */
export interface PoolOverride {
  provider: ProviderId;
  poolId: string;
  h5RemainingPct: number;
  h5ResetAt: string | null;
  weeklyRemainingPct: number;
  weeklyResetAt: string | null;
  updatedAt: string;
}

/** 数据可信度分级：exact=精确接口/快照，estimated=本地日志估算，manual=手动校准，unlinked=未接入本地数据 */
export type QuotaAccuracy = "exact" | "estimated" | "manual" | "unlinked";

export type ClaudePlanTier = "pro" | "max5" | "max20";

/** 本机只读扫描的脱敏诊断信息（不含任何对话文本或完整账号隐私） */
export interface LocalDiagnostics {
  scannedFiles: number;
  matchedEntries: number;
  dedupedEntries: number;
  detectedPlan: string | null;
  accountHint: string | null;
  missingFields: string[];
  note: string;
}

/** 单个模型池的本地只读额度快照 */
export interface LocalPoolUsage {
  h5RemainingPct: number | null;
  h5ResetAt: string | null;
  weeklyRemainingPct: number | null;
  weeklyResetAt: string | null;
  tokens5h: number;
  tokensWeekly: number;
  lastEventAt: string | null;
}

export type LocalToolKey = "antigravity" | "codex" | "claude";

/** Rust 端 L1 本地只读日志探测结果 */
export interface LocalToolUsage {
  provider: ProviderId;
  toolName: string;
  detected: boolean;
  accuracy: QuotaAccuracy;
  resolvedPath: string | null;
  pathSource: "custom" | "env" | "default" | "none";
  h5RemainingPct: number | null;
  h5ResetAt: string | null;
  weeklyRemainingPct: number | null;
  weeklyResetAt: string | null;
  tokens5h: number;
  tokensWeekly: number;
  filesScanned: number;
  lastEventAt: string | null;
  pools?: Record<string, LocalPoolUsage>;
  diagnostics?: LocalDiagnostics;
}

export interface CursorBucketSnapshot {
  enabled: boolean;
  remainingPct: number | null;
  usedCents: number | null;
  limitCents: number | null;
  remainingCents: number | null;
  usedRequests: number | null;
  maxRequests: number | null;
}

export interface CursorQuotaResult {
  ok: boolean;
  status: "exact" | "auth_expired" | "unconfigured" | "error";
  membershipType: string | null;
  limitType: string | null;
  isUnlimited: boolean;
  billingCycleStart: string | null;
  billingCycleEnd: string | null;
  individual: CursorBucketSnapshot | null;
  teamOrOnDemand: CursorBucketSnapshot | null;
  teamBucketKind: "pooled" | "onDemand" | "none";
  displayMessage: string | null;
  errorMessage: string | null;
  fetchedAt: string;
}

export interface AntigravitySidecarStatus {
  installed: boolean;
  synced: boolean;
  sidecarDir: string | null;
  quotaFile: string | null;
  lastUpdatedAt: string | null;
  tierName: string | null;
  nodeAvailable: boolean;
}

export interface DesktopSettings {
  onboardingCompleted: boolean;
  language: AppLanguage;
  subscribedProviders: ProviderId[];
  /** 4 个 AI 平台的自定义展示顺序（决定首页 Tab 顺序与设置页顺序） */
  providerOrder: ProviderId[];
  enableSystemNotifications: boolean;
  enableFireworks: boolean;
  enableLocalLogs: boolean;
  claudePlanTier: ClaudePlanTier;
  customLogPaths: Partial<Record<LocalToolKey, string>>;
  /** 仅保存在本机 settings.json，绝不上传至云端同步接口 */
  cursorSessionToken: string;
  apiBaseUrl: string;
  profileKey: string;
  notifiedEventIds: string[];
  poolOverrides: Record<string, PoolOverride>;
}

export interface UserSyncState {
  profileKey: string;
  language: AppLanguage;
  subscribedProviders: ProviderId[];
  notifiedKeys: string[];
  poolOverrides: Record<string, PoolOverride>;
  updatedAt: string;
}
