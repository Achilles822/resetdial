import { NextResponse } from "next/server";
import { getAllResets } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const auth = request.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const data = await getAllResets({ force: true });
    const summary = Object.fromEntries(
      Object.entries(data.providers).map(([k, v]) => [
        k,
        { count: v.events.length, checkedAt: v.checkedAt },
      ])
    );
    return NextResponse.json({
      ok: true,
      storage: data.storage,
      syncedAt: data.syncedAt,
      summary,
    });
  } catch (err) {
    console.error("[POST /api/sync] failed:", err);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
