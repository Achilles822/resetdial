import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import {
  DEFAULT_DESKTOP_SETTINGS,
  PROVIDER_IDS,
  type AppLanguage,
  type PoolOverride,
  type ProviderId,
  type UserSyncState,
} from "@reset-monitor/shared";
import { db, hasDatabase } from "@/db";
import { userStates } from "@/db/schema";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const memoryUserStates = new Map<string, UserSyncState>();

function checkSyncToken(request: Request): boolean {
  const expected = process.env.SYNC_TOKEN?.trim();
  if (!expected) return true;
  return request.headers.get("authorization") === `Bearer ${expected}`;
}

function sanitizeProviders(raw: unknown): ProviderId[] {
  if (!Array.isArray(raw)) return DEFAULT_DESKTOP_SETTINGS.subscribedProviders;
  const filtered = raw.filter(
    (item): item is ProviderId =>
      typeof item === "string" && (PROVIDER_IDS as string[]).includes(item)
  );
  return filtered.length > 0
    ? filtered
    : DEFAULT_DESKTOP_SETTINGS.subscribedProviders;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  if (!checkSyncToken(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const { searchParams } = new URL(request.url);
  const profileKey = (searchParams.get("profile") || "default").slice(0, 64);

  if (!hasDatabase || !db) {
    const existing = memoryUserStates.get(profileKey);
    const fallback: UserSyncState = existing ?? {
      profileKey,
      language: "zh",
      subscribedProviders: DEFAULT_DESKTOP_SETTINGS.subscribedProviders,
      notifiedKeys: [],
      poolOverrides: {},
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json(fallback, { headers: CORS_HEADERS });
  }

  const [row] = await db
    .select()
    .from(userStates)
    .where(eq(userStates.profileKey, profileKey));

  const payload: UserSyncState = row
    ? {
        profileKey: row.profileKey,
        language: row.language === "en" ? "en" : "zh",
        subscribedProviders: sanitizeProviders(row.subscribedProviders),
        notifiedKeys: row.notifiedKeys ?? [],
        poolOverrides: row.poolOverridesJson ?? {},
        updatedAt: new Date(row.updatedAt).toISOString(),
      }
    : {
        profileKey,
        language: "zh",
        subscribedProviders: DEFAULT_DESKTOP_SETTINGS.subscribedProviders,
        notifiedKeys: [],
        poolOverrides: {},
        updatedAt: new Date().toISOString(),
      };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}

export async function PUT(request: Request) {
  if (!checkSyncToken(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const body = (await request.json()) as {
    profileKey?: string;
    language?: AppLanguage;
    subscribedProviders?: ProviderId[];
    notifiedKeys?: string[];
    poolOverrides?: Record<string, PoolOverride>;
  };

  const profileKey = (body.profileKey || "default").slice(0, 64);
  const language: AppLanguage = body.language === "en" ? "en" : "zh";
  const subscribedProviders = sanitizeProviders(body.subscribedProviders);
  const notifiedKeys = Array.isArray(body.notifiedKeys)
    ? body.notifiedKeys.slice(-500)
    : [];
  const poolOverrides =
    body.poolOverrides && typeof body.poolOverrides === "object"
      ? body.poolOverrides
      : {};

  const now = new Date();

  if (hasDatabase && db) {
    await db
      .insert(userStates)
      .values({
        profileKey,
        language,
        subscribedProviders,
        notifiedKeys,
        poolOverridesJson: poolOverrides,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userStates.profileKey,
        set: {
          language,
          subscribedProviders,
          notifiedKeys,
          poolOverridesJson: poolOverrides,
          updatedAt: now,
        },
      });
  }

  const payload: UserSyncState = {
    profileKey,
    language,
    subscribedProviders,
    notifiedKeys,
    poolOverrides,
    updatedAt: now.toISOString(),
  };

  if (!hasDatabase || !db) {
    memoryUserStates.set(profileKey, payload);
  }

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
