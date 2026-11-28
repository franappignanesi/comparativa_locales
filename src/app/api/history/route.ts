import { NextRequest, NextResponse } from "next/server";
import { getPriceHistoryReport } from "@/lib/history";
import { getLatestPrices } from "@/lib/prices";
import { DEFAULT_REGION, REGIONS, type RegionId } from "@/lib/regions";

export const maxDuration = 30;

export async function GET(request: NextRequest) {
  const includeFullItad = request.nextUrl.searchParams.get("full") === "1";
  const region = parseRegion(request.nextUrl.searchParams.get("region"));
  const gameId = request.nextUrl.searchParams.get("gameId");
  if (!gameId || gameId.length > 200) return NextResponse.json({ error: "A valid gameId is required" }, { status: 400 });
  const latest = await getLatestPrices({ region, gameIds: new Set([gameId]) });
  const history = await getPriceHistoryReport(latest, { refreshItad: false, includeFullItad, gameIds: new Set([gameId]) });
  const response = NextResponse.json({
    ...history,
    lowsByGame: history.lowsByGame[gameId] ? { [gameId]: history.lowsByGame[gameId] } : {},
    entriesByGame: { [gameId]: history.entriesByGame[gameId] ?? [] }
  });
  response.headers.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  return response;
}

function parseRegion(value: string | null): RegionId {
  return REGIONS.some((region) => region.id === value) ? (value as RegionId) : DEFAULT_REGION;
}
