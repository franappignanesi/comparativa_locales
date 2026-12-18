import { analyzePrices, type AnalysisSummary } from "./analysis";
import { getPriceHistoryReport } from "./history";
import { getLatestPrices } from "./prices";
import { DEFAULT_REGION, type RegionId } from "./regions";
import { getGameSample } from "./sample-builder";
import type { GameSample, LatestPrices, NormalizedPrice, PriceHistoryReport, StoreId } from "./types";
import { STORES } from "./types";
import { getWeekendGames, WEEKEND_FILTER, type WeekendGame } from "./weekend-games";
import { AUTUMN_FILTER, activeCatalogFilter, steamIdentity, steamOfferDiscount, steamOfferScore } from "./autumn-offers";
import { offerSeasonForFilter } from "./seasonal-offers";

export type CatalogMode = "strict" | "broad";

export type CatalogParams = {
  mode?: CatalogMode;
  query?: string;
  category?: string;
  filter?: string;
  sort?: string;
  limit?: number;
  offset?: number;
  refresh?: boolean;
  region?: RegionId;
  stores?: StoreId[];
  useCachedExchangeRate?: boolean;
  gameId?: string;
};

export type CatalogResponse = {
  seasonalSelection?: PriceRow[];
  autumnSelection?: PriceRow[];
  featuredWeekend?: PriceRow;
  weekend?: { games: Array<WeekendGame & { gameId: string; coverUrl: string | null }>; offers: PriceRow[] };
  latest: LatestPrices;
  history: PriceHistoryReport;
  analysis: {
    strict: AnalysisSummary;
    broad: AnalysisSummary;
  };
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
  sampleMeta: {
    strictTotal: number;
    broadTotal: number;
    rejectedTotal: number;
  };
};

type PriceRow = LatestPrices["prices"][number];

const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 120;

export async function getCatalogPage(params: CatalogParams = {}): Promise<CatalogResponse> {
  params = { ...params, filter: activeCatalogFilter(params.filter ?? "todos") };
  const region = params.region ?? DEFAULT_REGION;
  const [sample, latest] = await Promise.all([getGameSample(), getLatestPrices({ refresh: params.refresh, region, useCachedExchangeRate: params.useCachedExchangeRate })]);
  const strictIds = new Set(sample.strictSample.map((game) => game.id));
  const broadIds = new Set(sample.broadSample.map((game) => game.id));
  const expandedLatest = expandLatestWithSample(latest, sample);
  const weekendGames = getWeekendGames();
  const weekendByAppId = new Map(weekendGames.map((game) => [game.steamAppId, game]));
  const appIdByGameId = new Map(sample.broadSample.map((game) => [game.id, game.identifiers.steamAppId]));
  expandedLatest.prices = expandedLatest.prices.map((row) => ({ ...row, weekendGame: weekendByAppId.get(appIdByGameId.get(row.gameId) ?? 0) }));
  if (params.filter === WEEKEND_FILTER) {
    const matchedApps = new Set(sample.broadSample.map((game) => game.identifiers.steamAppId));
    weekendGames.filter((game) => !matchedApps.has(game.steamAppId)).forEach((game) => {
      expandedLatest.prices.push({ gameId: `shux-steam-${game.steamAppId}`, gameTitle: game.title,
        coverUrl: game.coverUrl,
        category: "AA", releaseYear: 0, comparisonStatus: "missing_some_stores", prices: {}, weekendGame: game });
    });
  }
  const activeStores = normalizeStores(params.stores);
  const analysis = {
    strict: analyzePrices(expandedLatest, strictIds, activeStores),
    broad: analyzePrices(expandedLatest, broadIds, activeStores)
  };
  const mode = params.mode === "strict" ? "strict" : "broad";
  const season = offerSeasonForFilter(params.filter);
  const autumn = Boolean(season);
  const gamesById = new Map(sample.broadSample.map(game => [game.id, game]));
  const autumnSelection = season && activeStores.includes("steam") ? season.selection.flatMap(item => {
    const game = sample.broadSample.find(game => steamIdentity(game.identifiers) === steamIdentity(item));
    const row = expandedLatest.prices.find(row => row.gameId === game?.id);
    return row ? [{ ...row, gameTitle: item.title }] : [];
  }) : [];
  const autumnHistory = autumn ? await getPriceHistoryReport(expandedLatest, { refreshItad: false, summaryOnly: true }) : null;
  const limit = clampLimit(params.limit);
  const offset = Math.max(0, params.offset ?? 0);
  const filtered = filterAndSortRows(expandedLatest.prices, sample, analysis[mode], { ...params, stores: activeStores, mode });
  if (autumn && (params.sort ?? "relevancia") === "relevancia") {
    const scores = new Map(filtered.map(row => [row.gameId, steamOfferScore(row, gamesById.get(row.gameId), autumnHistory?.lowsByGame[row.gameId]?.steam, season?.selection)]));
    filtered.sort((a, b) => scores.get(b.gameId)! - scores.get(a.gameId)! || a.gameTitle.localeCompare(b.gameTitle));
  }
  const rows = compactRows(filtered.slice(offset, offset + limit));
  const featuredWeekend = expandedLatest.prices.filter((row) => row.weekendGame)
    .sort((a, b) => (b.weekendGame?.reviewDate ?? "").localeCompare(a.weekendGame?.reviewDate ?? ""))[0];
  const pageGameIds = new Set(rows.map((row) => row.gameId));
  if (featuredWeekend) pageGameIds.add(featuredWeekend.gameId);
  for (const row of autumnSelection) pageGameIds.add(row.gameId);
  const history = autumnHistory ?? await getPriceHistoryReport(expandedLatest, { refreshItad: params.refresh, gameIds: pageGameIds, summaryOnly: true });

  return {
    ...(autumn ? { seasonalSelection: compactRows(autumnSelection), ...(params.filter === AUTUMN_FILTER ? { autumnSelection: compactRows(autumnSelection) } : {}) } : {}),
    ...(featuredWeekend ? { featuredWeekend: compactRows([featuredWeekend])[0] } : {}),
    ...(params.filter === WEEKEND_FILTER ? { weekend: {
      games: expandedLatest.prices.filter((row) => row.weekendGame).map((row) => ({ ...row.weekendGame!, gameId: row.gameId, coverUrl: row.coverUrl ?? null })),
      offers: compactRows(expandedLatest.prices.filter((row) => row.weekendGame && maxDiscountPct(row, activeStores) > 0).sort((a, b) => maxDiscountPct(b, activeStores) - maxDiscountPct(a, activeStores)).slice(0, 6)),
    } } : {}),
    latest: {
      ...expandedLatest,
      prices: rows,
      errors: expandedLatest.errors.filter((error) => pageGameIds.has(error.gameId))
    },
    history: sliceHistory(history, pageGameIds, activeStores),
    analysis: {
      strict: sliceAnalysis(analysis.strict, pageGameIds),
      broad: sliceAnalysis(analysis.broad, pageGameIds)
    },
    pagination: {
      total: filtered.length,
      limit,
      offset,
      hasMore: offset + rows.length < filtered.length
    },
    sampleMeta: {
      strictTotal: sample.strictSample.length,
      broadTotal: sample.broadSample.length,
      rejectedTotal: sample.rejected.length
    }
  };
}

export function expandLatestWithSample(latest: LatestPrices, sample: GameSample): LatestPrices {
  const rowsById = new Map(latest.prices.map((row) => [row.gameId, row]));
  const prices = uniqueRowsByGameId(sample.broadSample).map((game) => {
    const existing = rowsById.get(game.id);
    if (existing) {
      return {
        ...existing,
        itadId: game.identifiers.itadId ?? existing.itadId,
        productKind: game.productKind ?? existing.productKind,
        isFree: game.isFree,
        coverUrl: game.coverUrl ?? existing.coverUrl ?? null,
        primaryTag: existing.primaryTag ?? game.primaryTag ?? null,
        category: game.category,
        releaseYear: game.releaseYear,
        comparisonStatus: game.comparisonStatus
      };
    }
    return {
      itadId: game.identifiers.itadId,
      productKind: game.productKind,
      gameId: game.id,
      gameTitle: game.title,
      isFree: game.isFree,
      coverUrl: game.coverUrl ?? null,
      primaryTag: game.primaryTag ?? null,
      category: game.category,
      releaseYear: game.releaseYear,
      comparisonStatus: game.comparisonStatus,
      prices: {}
    };
  });

  return {
    ...latest,
    prices
  };
}

function uniqueRowsByGameId<T extends { id: string }>(rows: T[]): T[] {
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

export function filterAndSortRows(
  rows: PriceRow[],
  sample: GameSample,
  analysis: AnalysisSummary,
  params: CatalogParams & { mode: CatalogMode }
): PriceRow[] {
  const selectedSample = params.mode === "strict" ? sample.strictSample : sample.broadSample;
  const ids = new Set(selectedSample.map((game) => game.id));
  const normalizedQuery = normalizeSearchText(params.query ?? "");
  const category = params.category ?? "todas";
  const filter = params.filter ?? "todos";
  const seasonal = Boolean(offerSeasonForFilter(filter));
  const sort = params.sort ?? "diferencia";
  const activeStores = normalizeStores(params.stores);

  return rows
    .filter((row) => ids.has(row.gameId) || (filter === WEEKEND_FILTER && row.weekendGame))
    .filter((row) => !params.gameId || row.gameId === params.gameId)
    .filter((row) => !normalizedQuery || normalizeSearchText(row.gameTitle).includes(normalizedQuery))
    .filter((row) => Boolean(params.gameId) || filter === WEEKEND_FILTER || hasAnyCurrentPrice(row, activeStores))
    .filter((row) => {
      if (category === "todas") return true;
      if (steamCategory(row) === category) return true;
      if (category === "AAA") return row.category === "AAA nuevo" || row.category === "AAA viejo";
      return row.category === category;
    })
    .filter((row) => {
      const gameAnalysis = analysis.games[row.gameId];
      if (filter === WEEKEND_FILTER) return Boolean(row.weekendGame);
      if (filter === "ofertas") return activeStores.some((store) => (discountPct(row.prices[store]) ?? 0) > 0);
      if (filter === "steam-ofertas") return activeStores.includes("steam") && (discountPct(row.prices.steam) ?? 0) > 0;
      if (seasonal) return activeStores.includes("steam") && steamOfferDiscount(row) > 0;
      if (filter === "diferencias") return (gameAnalysis?.differenceVsSteam ?? 0) < -1000;
      if (filter === "historicos") return true;
      if (filter === "revision") return Boolean(gameAnalysis?.needsReview);
      if (filter === "completos") return gameAnalysis?.coverage === activeStores.length;
      return true;
    })
    .sort((a, b) => {
      if (seasonal && sort === "relevancia") return 0;
      if (sort === "recientes" || (filter === WEEKEND_FILTER && sort === "relevancia")) return (b.weekendGame?.reviewDate ?? "").localeCompare(a.weekendGame?.reviewDate ?? "") || a.gameTitle.localeCompare(b.gameTitle);
      if (sort === "descuento") return seasonal ? steamOfferDiscount(b) - steamOfferDiscount(a) || a.gameTitle.localeCompare(b.gameTitle) : maxDiscountPct(b, activeStores) - maxDiscountPct(a, activeStores);
      if (seasonal && sort === "precio") return (a.prices.steam?.arsFinalPrice ?? Infinity) - (b.prices.steam?.arsFinalPrice ?? Infinity);
      if (filter === "steam-ofertas" && sort === "relevancia") return compareSteamOfferRelevance(a, b, analysis);
      if (filter === "ofertas" && sort === "relevancia") return maxDiscountPct(b, activeStores) - maxDiscountPct(a, activeStores);
      return compareRows(a, b, analysis, sort);
    });
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasAnyCurrentPrice(row: PriceRow, stores: StoreId[]): boolean {
  return stores.some((store) => {
    const price = row.prices[store];
    return Boolean(price?.available && price.arsFinalPrice != null);
  });
}

function maxDiscountPct(row: PriceRow, stores: StoreId[]): number {
  return Math.max(0, ...stores.map((store) => discountPct(row.prices[store]) ?? 0));
}

function normalizeStores(stores: StoreId[] | undefined): StoreId[] {
  const valid = stores?.filter((store, index) => STORES.includes(store) && stores.indexOf(store) === index) ?? [];
  return valid.length ? valid : [...STORES];
}

function discountPct(price: PriceRow["prices"][StoreId]): number | null {
  if (!price?.available) return null;
  if (typeof price.discountPct === "number" && Number.isFinite(price.discountPct) && price.discountPct > 0) {
    return Math.round(price.discountPct);
  }
  if (price.arsBasePrice != null && price.arsFinalPrice != null && price.arsBasePrice > price.arsFinalPrice) {
    return Math.round((1 - price.arsFinalPrice / price.arsBasePrice) * 100);
  }
  return null;
}

function steamCategory(row: PriceRow): string {
  return row.primaryTag?.trim() || row.category;
}

function compareRows(a: PriceRow, b: PriceRow, analysis: AnalysisSummary, sort: string): number {
  const analysisA = analysis.games[a.gameId];
  const analysisB = analysis.games[b.gameId];
  if (sort === "precio") {
    return (analysisA?.winnerPrice ?? Number.MAX_SAFE_INTEGER) - (analysisB?.winnerPrice ?? Number.MAX_SAFE_INTEGER);
  }
  if (sort === "cobertura") return (analysisB?.coverage ?? 0) - (analysisA?.coverage ?? 0);
  if (sort === "nombre") return a.gameTitle.localeCompare(b.gameTitle);
  return (analysisA?.differenceVsSteam ?? Number.MAX_SAFE_INTEGER) - (analysisB?.differenceVsSteam ?? Number.MAX_SAFE_INTEGER);
}

function compareSteamOfferRelevance(a: PriceRow, b: PriceRow, analysis: AnalysisSummary): number {
  const discountDiff = (discountPct(b.prices.steam) ?? 0) - (discountPct(a.prices.steam) ?? 0);
  if (discountDiff !== 0) return discountDiff;
  const coverageDiff = (analysis.games[b.gameId]?.coverage ?? 0) - (analysis.games[a.gameId]?.coverage ?? 0);
  if (coverageDiff !== 0) return coverageDiff;
  const priceDiff = (a.prices.steam?.arsFinalPrice ?? Number.MAX_SAFE_INTEGER) - (b.prices.steam?.arsFinalPrice ?? Number.MAX_SAFE_INTEGER);
  if (priceDiff !== 0) return priceDiff;
  return a.gameTitle.localeCompare(b.gameTitle);
}

function sliceHistory(history: PriceHistoryReport, gameIds: Set<string>, stores: StoreId[]): PriceHistoryReport {
  return {
    ...history,
    lowsByGame: Object.fromEntries(
      Object.entries(history.lowsByGame)
        .filter(([gameId]) => gameIds.has(gameId))
        .map(([gameId, lows]) => [gameId, Object.fromEntries(stores.map((store) => [store, lows[store]]).filter(([, low]) => low != null))])
    ),
    entriesByGame: {}
  };
}

function sliceAnalysis(summary: AnalysisSummary, gameIds: Set<string>): AnalysisSummary {
  return {
    ...summary,
    games: Object.fromEntries(Object.entries(summary.games).filter(([gameId]) => gameIds.has(gameId)))
  };
}

function compactRows(rows: PriceRow[]): PriceRow[] {
  return rows.map((row) => ({
    ...row,
    prices: Object.fromEntries(
      Object.entries(row.prices).map(([store, price]) => [store, price ? compactPrice(price) : price])
    ) as PriceRow["prices"]
  }));
}

function compactPrice(price: NormalizedPrice): NormalizedPrice {
  return {
    ...price,
    raw: null
  };
}

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit ?? DEFAULT_LIMIT)));
}
