import { desc, eq } from "drizzle-orm";
import {
  PROVIDERS,
  PROVIDER_IDS,
  type MonitorHealth,
  type PostContextItem,
  type ProviderId,
  type ProviderSnapshot,
  type ResetEventItem,
  type ResetSourcePost,
  type ResetsApiResponse,
} from "@reset-monitor/shared";
import { db, hasDatabase } from "@/db";
import { providerStates, resetEvents, sourcePosts } from "@/db/schema";

const UPSTREAM_BASE = "https://aihot.news/api/v1";
const SYNC_TTL_MS = 10 * 60 * 1000; // 10 分钟，与上游采集周期一致

interface MemoryCacheEntry {
  snapshot: ProviderSnapshot;
  etag: string | null;
  syncedAtMs: number;
}

const memoryStore = new Map<ProviderId, MemoryCacheEntry>();

/* eslint-disable @typescript-eslint/no-explicit-any */
function normalizeContext(raw: any): PostContextItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c: any) => ({
    id: String(c?.id ?? ""),
    author: String(c?.author ?? ""),
    relation: String(c?.relation ?? "quote"),
    text: String(c?.text ?? ""),
    originalText: String(c?.originalText ?? ""),
    url: String(c?.url ?? ""),
  }));
}

function normalizePost(raw: any): ResetSourcePost {
  return {
    id: String(raw?.id ?? ""),
    author: String(raw?.author ?? ""),
    publishedAt: String(raw?.publishedAt ?? ""),
    stage: raw?.stage ? String(raw.stage) : undefined,
    kind: raw?.kind ? String(raw.kind) : undefined,
    text: String(raw?.text ?? ""),
    originalText: String(raw?.originalText ?? ""),
    fullText: raw?.fullText ? String(raw.fullText) : undefined,
    fullOriginalText: raw?.fullOriginalText
      ? String(raw.fullOriginalText)
      : undefined,
    context: normalizeContext(raw?.context),
    url: String(raw?.url ?? ""),
  };
}

function normalizeEvent(provider: ProviderId, raw: any): ResetEventItem {
  return {
    id: String(raw?.id ?? ""),
    provider,
    type: String(raw?.type ?? "direct_reset"),
    label: String(raw?.label ?? "额度重置"),
    displayLabel: String(raw?.displayLabel ?? raw?.label ?? "额度重置"),
    status: String(raw?.status ?? "confirmed"),
    title: String(raw?.title ?? "额度重置"),
    scope: String(raw?.scope ?? raw?.presentation?.scopeLabel ?? ""),
    audienceZh: raw?.presentation?.audienceZh
      ? String(raw.presentation.audienceZh)
      : null,
    createdAt: String(raw?.createdAt ?? raw?.updatedAt ?? new Date().toISOString()),
    updatedAt: String(raw?.updatedAt ?? raw?.createdAt ?? new Date().toISOString()),
    confirmedAt: raw?.confirmedAt ? String(raw.confirmedAt) : null,
    occurredOn: raw?.occurredOn ? String(raw.occurredOn) : null,
    schedule: raw?.schedule
      ? {
          precision: String(raw.schedule.precision ?? "unknown"),
          from: raw.schedule.from ? String(raw.schedule.from) : null,
          through: raw.schedule.through ? String(raw.schedule.through) : null,
          label: raw.schedule.label ? String(raw.schedule.label) : null,
        }
      : null,
    posts: Array.isArray(raw?.posts) ? raw.posts.map(normalizePost) : [],
    url: String(raw?.url ?? `https://aihot.news/${provider}-reset`),
  };
}

function normalizeMonitor(raw: any): MonitorHealth | null {
  if (!raw || typeof raw !== "object") return null;
  return {
    status: String(raw.status ?? "unknown"),
    lastAttemptAt: raw.lastAttemptAt ? String(raw.lastAttemptAt) : null,
    lastCollectedAt: raw.lastCollectedAt ? String(raw.lastCollectedAt) : null,
    lastVerifiedAt: raw.lastVerifiedAt ? String(raw.lastVerifiedAt) : null,
    pendingCount: Number(raw.pendingCount ?? 0),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

async function fetchUpstream(
  slug: string,
  mode: "full" | "recent",
  etag?: string | null
) {
  const url =
    mode === "recent"
      ? `${UPSTREAM_BASE}/${slug}/recent`
      : `${UPSTREAM_BASE}/${slug}`;

  const headers: Record<string, string> = {
    "Accept-Encoding": "gzip",
    "User-Agent": "aihot-api/2.0.0",
    Accept: "application/json",
  };
  if (etag) {
    headers["If-None-Match"] = etag;
  }

  const res = await fetch(url, { headers, cache: "no-store" });
  if (res.status === 304) {
    return { notModified: true as const, etag: res.headers.get("etag") ?? etag ?? null };
  }
  if (!res.ok) {
    throw new Error(`Upstream ${url} failed with HTTP ${res.status}`);
  }
  const data = await res.json();
  return {
    notModified: false as const,
    etag: res.headers.get("etag"),
    data,
  };
}

export async function syncProvider(
  providerId: ProviderId,
  options: { force?: boolean; mode?: "auto" | "full" | "recent" } = {}
): Promise<ProviderSnapshot> {
  const meta = PROVIDERS.find((p) => p.id === providerId);
  if (!meta) throw new Error(`Unknown provider: ${providerId}`);

  const now = new Date();
  const nowIso = now.toISOString();

  // 无上游公告流（如 Cursor 仅本地账单查询）直接返回空快照
  if (!meta.upstreamSlug) {
    return {
      provider: providerId,
      checkedAt: nowIso,
      syncedAt: nowIso,
      historyFrom: null,
      count: 0,
      monitor: null,
      events: [],
      activities: [],
    };
  }

  // 1. 无 DATABASE_URL 时，降级为内存缓存模式（本地开箱即用）
  if (!hasDatabase || !db) {
    const cached = memoryStore.get(providerId);
    if (
      cached &&
      !options.force &&
      Date.now() - cached.syncedAtMs < SYNC_TTL_MS
    ) {
      return cached.snapshot;
    }

    try {
      const result = await fetchUpstream(
        meta.upstreamSlug,
        "full",
        cached?.etag
      );
      if (result.notModified && cached) {
        cached.syncedAtMs = Date.now();
        cached.snapshot.syncedAt = nowIso;
        return cached.snapshot;
      }
      if (!result.notModified) {
        const raw = result.data;
        const events: ResetEventItem[] = Array.isArray(raw?.events)
          ? raw.events.map((e: unknown) => normalizeEvent(providerId, e))
          : [];
        const activities: ResetSourcePost[] = Array.isArray(raw?.activities)
          ? raw.activities.map(normalizePost)
          : [];

        const snapshot: ProviderSnapshot = {
          provider: providerId,
          checkedAt: raw?.checkedAt ? String(raw.checkedAt) : null,
          syncedAt: nowIso,
          historyFrom: raw?.historyFrom ? String(raw.historyFrom) : null,
          count: Number(raw?.count ?? events.length),
          monitor: normalizeMonitor(raw?.monitor),
          events,
          activities,
        };
        memoryStore.set(providerId, {
          snapshot,
          etag: result.etag,
          syncedAtMs: Date.now(),
        });
        return snapshot;
      }
    } catch (err) {
      if (cached) return cached.snapshot;
      console.error(`[syncProvider:${providerId}] memory fallback error:`, err);
    }

    return {
      provider: providerId,
      checkedAt: null,
      syncedAt: nowIso,
      historyFrom: null,
      count: 0,
      monitor: null,
      events: [],
      activities: [],
    };
  }

  // 2. Neon Postgres 持久化模式
  const [stateRow] = await db
    .select()
    .from(providerStates)
    .where(eq(providerStates.provider, providerId));

  const lastSyncedMs = stateRow?.lastSyncedAt
    ? new Date(stateRow.lastSyncedAt).getTime()
    : 0;
  const needSync =
    options.force || !stateRow || Date.now() - lastSyncedMs >= SYNC_TTL_MS;

  if (needSync) {
    // 首次或超过 24 小时执行一次 full，其余 10 分钟轮询走 recent 节省流量
    const fullSyncedMs = stateRow?.fullSyncedAt
      ? new Date(stateRow.fullSyncedAt).getTime()
      : 0;
    const mode: "full" | "recent" =
      options.mode === "full" ||
      !stateRow?.fullSyncedAt ||
      Date.now() - fullSyncedMs > 24 * 60 * 60 * 1000
        ? "full"
        : "recent";

    const prevEtag =
      mode === "full" ? stateRow?.lastFullEtag : stateRow?.lastRecentEtag;

    try {
      const result = await fetchUpstream(meta.upstreamSlug, mode, prevEtag);

      if (result.notModified) {
        await db
          .insert(providerStates)
          .values({
            provider: providerId,
            lastSyncedAt: now,
          })
          .onConflictDoUpdate({
            target: providerStates.provider,
            set: { lastSyncedAt: now },
          });
      } else {
        const raw = result.data;
        const events: ResetEventItem[] = Array.isArray(raw?.events)
          ? raw.events.map((e: unknown) => normalizeEvent(providerId, e))
          : [];
        const activities: ResetSourcePost[] = Array.isArray(raw?.activities)
          ? raw.activities.map(normalizePost)
          : [];

        // Upsert provider state
        await db
          .insert(providerStates)
          .values({
            provider: providerId,
            lastFullEtag: mode === "full" ? result.etag : stateRow?.lastFullEtag ?? null,
            lastRecentEtag:
              mode === "recent" ? result.etag : stateRow?.lastRecentEtag ?? null,
            checkedAt: raw?.checkedAt ? String(raw.checkedAt) : stateRow?.checkedAt ?? null,
            historyFrom:
              mode === "full"
                ? raw?.historyFrom
                  ? String(raw.historyFrom)
                  : null
                : stateRow?.historyFrom ?? null,
            totalCount:
              mode === "full"
                ? Number(raw?.count ?? events.length)
                : Math.max(stateRow?.totalCount ?? 0, events.length),
            monitorJson: normalizeMonitor(raw?.monitor),
            lastSyncedAt: now,
            fullSyncedAt: mode === "full" ? now : stateRow?.fullSyncedAt ?? null,
          })
          .onConflictDoUpdate({
            target: providerStates.provider,
            set: {
              ...(mode === "full"
                ? {
                    lastFullEtag: result.etag,
                    fullSyncedAt: now,
                    historyFrom: raw?.historyFrom ? String(raw.historyFrom) : null,
                    totalCount: Number(raw?.count ?? events.length),
                  }
                : {
                    lastRecentEtag: result.etag,
                  }),
              checkedAt: raw?.checkedAt ? String(raw.checkedAt) : null,
              monitorJson: normalizeMonitor(raw?.monitor),
              lastSyncedAt: now,
            },
          });

        // Upsert events
        for (const ev of events) {
          if (!ev.id) continue;
          await db
            .insert(resetEvents)
            .values({
              provider: providerId,
              id: ev.id,
              type: ev.type,
              label: ev.label,
              displayLabel: ev.displayLabel,
              status: ev.status,
              title: ev.title,
              scope: ev.scope,
              audienceZh: ev.audienceZh,
              createdAt: ev.createdAt,
              updatedAt: ev.updatedAt,
              confirmedAt: ev.confirmedAt,
              occurredOn: ev.occurredOn,
              scheduleJson: ev.schedule,
              postsJson: ev.posts,
              url: ev.url,
            })
            .onConflictDoUpdate({
              target: [resetEvents.provider, resetEvents.id],
              set: {
                type: ev.type,
                label: ev.label,
                displayLabel: ev.displayLabel,
                status: ev.status,
                title: ev.title,
                scope: ev.scope,
                audienceZh: ev.audienceZh,
                updatedAt: ev.updatedAt,
                confirmedAt: ev.confirmedAt,
                occurredOn: ev.occurredOn,
                scheduleJson: ev.schedule,
                postsJson: ev.posts,
                url: ev.url,
              },
            });
        }

        // Upsert activities / source posts
        for (const post of activities) {
          if (!post.id) continue;
          await db
            .insert(sourcePosts)
            .values({
              provider: providerId,
              postId: post.id,
              author: post.author,
              publishedAt: post.publishedAt,
              stage: post.stage ?? null,
              kind: post.kind ?? null,
              textZh: post.text,
              textEn: post.originalText,
              fullTextZh: post.fullText ?? null,
              fullTextEn: post.fullOriginalText ?? null,
              contextJson: post.context,
              url: post.url,
            })
            .onConflictDoUpdate({
              target: [sourcePosts.provider, sourcePosts.postId],
              set: {
                stage: post.stage ?? null,
                kind: post.kind ?? null,
                textZh: post.text,
                textEn: post.originalText,
                fullTextZh: post.fullText ?? null,
                fullTextEn: post.fullOriginalText ?? null,
                contextJson: post.context,
              },
            });
        }
      }
    } catch (err) {
      console.error(`[syncProvider:${providerId}] Neon sync error:`, err);
    }
  }

  return readProviderFromDb(providerId);
}

async function readProviderFromDb(providerId: ProviderId): Promise<ProviderSnapshot> {
  if (!db) {
    return {
      provider: providerId,
      checkedAt: null,
      syncedAt: new Date().toISOString(),
      historyFrom: null,
      count: 0,
      monitor: null,
      events: [],
      activities: [],
    };
  }

  const [stateRow] = await db
    .select()
    .from(providerStates)
    .where(eq(providerStates.provider, providerId));

  const eventRows = await db
    .select()
    .from(resetEvents)
    .where(eq(resetEvents.provider, providerId))
    .orderBy(desc(resetEvents.updatedAt))
    .limit(120);

  const postRows = await db
    .select()
    .from(sourcePosts)
    .where(eq(sourcePosts.provider, providerId))
    .orderBy(desc(sourcePosts.publishedAt))
    .limit(60);

  return {
    provider: providerId,
    checkedAt: stateRow?.checkedAt ?? null,
    syncedAt: stateRow?.lastSyncedAt
      ? new Date(stateRow.lastSyncedAt).toISOString()
      : new Date().toISOString(),
    historyFrom: stateRow?.historyFrom ?? null,
    count: stateRow?.totalCount || eventRows.length,
    monitor: stateRow?.monitorJson ?? null,
    events: eventRows.map((row) => ({
      id: row.id,
      provider: providerId,
      type: row.type,
      label: row.label,
      displayLabel: row.displayLabel,
      status: row.status,
      title: row.title,
      scope: row.scope,
      audienceZh: row.audienceZh,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      confirmedAt: row.confirmedAt,
      occurredOn: row.occurredOn,
      schedule: row.scheduleJson ?? null,
      posts: row.postsJson ?? [],
      url: row.url,
    })),
    activities: postRows.map((row) => ({
      id: row.postId,
      author: row.author,
      publishedAt: row.publishedAt,
      stage: row.stage ?? undefined,
      kind: row.kind ?? undefined,
      text: row.textZh,
      originalText: row.textEn,
      fullText: row.fullTextZh ?? undefined,
      fullOriginalText: row.fullTextEn ?? undefined,
      context: row.contextJson ?? [],
      url: row.url,
    })),
  };
}

export async function getAllResets(options: { force?: boolean } = {}): Promise<ResetsApiResponse> {
  const entries = await Promise.all(
    PROVIDER_IDS.map(async (id) => [id, await syncProvider(id, options)] as const)
  );
  const providers = Object.fromEntries(entries) as Record<
    ProviderId,
    ProviderSnapshot
  >;

  return {
    storage: hasDatabase ? "neon" : "memory",
    syncedAt: new Date().toISOString(),
    providers,
  };
}
