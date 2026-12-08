import { NextResponse } from "next/server";
import { getAllResets } from "@/lib/sync";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force = searchParams.get("force") === "1";
    const data = await getAllResets({ force });
    return NextResponse.json(data, {
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (err) {
    console.error("[GET /api/resets] failed:", err);
    return NextResponse.json(
      { error: "Failed to load reset snapshots" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
