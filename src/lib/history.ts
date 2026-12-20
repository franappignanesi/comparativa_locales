import { dataPath, readJson, writeJson } from "./cache";
import { fetchItadFullHistoryForGames, fetchItadStoreLows } from "./itad";
import { DEFAULT_REGION, REGIONS, type RegionId } from "./regions";
import type { HistoricalLow, LatestPrices, PriceHistoryEntry, PriceHistoryReport, StoreId } from "./types";
import { STORES } from "./types";
import { mergeFullHistoryArchive } from "./history-backfill";
import { readIndexedHistory } from "./history-runtime";
import { correctLatestStoreIdentities, correctStoreHistoryEntries } from "./store-identity-corrections";

type PriceHistoryFile = {
  timestamp: string | null;
  entries: PriceHistoryEntry[];
};

type ItadHistoryFile = {
  timestamp: string | null;
  enabled: boolean;
  source: string;
  matchedGames: number;
  errors: string[];
  entries: PriceHistoryEntry[];
  checkedGames?: Record<string, string>;
};

const emptyHistory: PriceHistoryFile = { timestamp: null, entries: [] };
const emptyItad: ItadHistoryFile = {
  timestamp: null,
  enabled: false,
  source: "ITAD_API_KEY no configurada",
  matchedGames: 0,
  errors: [],
  entries: []
};
const MIN_FULL_HISTORY_POINTS = 2;
const FULL_HISTORY_CACHE_MAX_AGE_MS = 86400 * 1000;
const DEFAULT_OWN_HISTORY_RETENTION_DAYS = 120;

export async function appendLatestToHistory(latest: LatestPrices): Promise<void> {
  latest = correctLatestStoreIdentities(latest);
  if (!latest.timestamp) return;

  const filePath = priceHistoryPath(parseRegion(latest.region));
  const history = await readJson<PriceHistoryFile>(filePath, emptyHistory);
  const byDay = new Map(compactOwnHistory(history.entries).map((entry) => [ownHistoryKey(entry), entry]));

  for (const row of latest.prices) {
    for (const store of STORES) {
      const price = row.prices[store];
      if (!isReliableHistoryPrice(price)) continue;
      const entry: PriceHistoryEntry = {
        gameId: row.gameId,
        gameTitle: row.gameTitle,
        store,
        timestamp: price.fetchedAt ?? latest.timestamp,
        originalCurrency: price.originalCurrency,
        originalFinalPrice: price.originalFinalPrice,
        originalBasePrice: price.originalBasePrice,
        arsFinalPrice: price.arsFinalPrice,
        arsBasePrice: price.arsBasePrice,
        discountPct: price.discountPct,
        url: price.url,
        source: "snapshot",
        priceSource: price.source
      };
      const key = ownHistoryKey(entry);
      const current = byDay.get(key);
      if (!current || Date.parse(entry.timestamp) >= Date.parse(current.timestamp)) byDay.set(key, entry);
    }
  }

  const timestamp = Date.parse(history.timestamp ?? "") > Date.parse(latest.timestamp) ? history.timestamp : latest.timestamp;
  await writeJson(filePath, { timestamp, entries: compactOwnHistory([...byDay.values()]) });
}

export function isReliableHistoryPrice(price: LatestPrices["prices"][number]["prices"][StoreId]): price is NonNullable<typeof price> {
  return Boolean(price?.available && !price.isStale && !price.isEstimated && price.arsFinalPrice != null && Number.isFinite(price.arsFinalPrice) && price.arsFinalPrice > 0);
}

export async function getPriceHistoryReport(
  latest: LatestPrices,
  options: { refreshItad?: boolean; gameIds?: Set<string>; includeFullItad?: boolean; summaryOnly?: boolean } = {}
): Promise<PriceHistoryReport> {
  latest = correctLatestStoreIdentities(latest);
  const summaryOnly = options.summaryOnly || Boolean(process.env.VERCEL && !options.gameIds);
  const indexed = options.refreshItad && !process.env.VERCEL ? null : await readIndexedHistory(parseRegion(latest.region), options.gameIds, summaryOnly);
  if (!indexed && process.env.VERCEL) throw new Error("History index unavailable; refusing to load an unbounded archive during a web request");
  const ownHistory = indexed ? { ...indexed.manifest.parts.own, entries: indexed.entries.own } : await readJson<PriceHistoryFile>(priceHistoryPath(parseRegion(latest.region)), emptyHistory);
  const selectedLatest = options.gameIds ? { ...latest, prices: latest.prices.filter(row => options.gameIds!.has(row.gameId)) } : latest;
  const ownEntries = filterEntriesByGameIds(
    mergeHistoryEntries(filterCompatibleOwnEntries(filterEntriesByGameIds(ownHistory.entries, options.gameIds), latest), latestToHistoryEntries(selectedLatest)),
    options.gameIds
  );
  const itad = indexed ? { ...emptyItad, ...indexed.manifest.parts.itad, entries: indexed.entries.itad } : await getItadHistory(latest, options.refreshItad ?? false);
  const itadEntries = filterEntriesByGameIds(itad.entries, options.gameIds).map(entry => ({ ...entry, kind: "historical_low" as const }));
  const cachedFull = !options.includeFullItad ? emptyItad : indexed ? { ...emptyItad, ...indexed.manifest.parts.full, entries: indexed.entries.full } : await readJson<ItadHistoryFile>(itadFullHistoryPath(parseRegion(latest.region)), emptyItad);
  const cachedFullEntries = filterEntriesByGameIds(cachedFull.entries, options.gameIds);
  const baseEntries = [...ownEntries, ...itadEntries, ...cachedFullEntries];
  const fullHistoryGameIds = !indexed && !process.env.VERCEL && options.includeFullItad && options.gameIds
    ? fullHistoryGameIdsToRefresh(cachedFull, options.gameIds)
    : new Set<string>();
  const fullItad = fullHistoryGameIds.size ? await getFullItadHistory(latest, fullHistoryGameIds) : emptyItad;
  const entries = normalizeHistoricalEntries(
    correctStoreHistoryEntries([...baseEntries, ...filterEntriesByGameIds(fullItad.entries, options.gameIds)], latest),
    latest
  );
  const lowsByGame = buildLowsByGame(entries, latest);

  return {
    timestamp: new Date().toISOString(),
    ownHistoryStartedAt: summaryOnly && indexed ? indexed.manifest.ownStats.startedAt : firstTimestamp(ownEntries),
    ownSnapshots: summaryOnly && indexed ? indexed.manifest.ownStats.snapshots : new Set(ownEntries.map((entry) => entry.timestamp)).size,
    itad: {
      enabled: itad.enabled || cachedFull.enabled || fullItad.enabled,
      timestamp: fullItad.timestamp ?? cachedFull.timestamp ?? itad.timestamp,
      source: fullItad.enabled ? `${itad.source}; ${fullItad.source}` : itad.source,
      matchedGames: Math.max(itad.matchedGames, cachedFull.matchedGames, fullItad.matchedGames),
      errors: [...itad.errors, ...fullItad.errors]
    },
    lowsByGame,
    entriesByGame: summaryOnly ? {} : buildEntriesByGame(entries)
  };
}

export function gameIdsMissingHistory(entries: PriceHistoryEntry[], gameIds: Set<string>): Set<string> {
  const days = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.kind === "historical_low" || !Number.isFinite(Date.parse(entry.timestamp))) continue;
    const gameDays = days.get(entry.gameId) ?? new Set<string>();
    gameDays.add(entryDay(entry.timestamp));
    days.set(entry.gameId, gameDays);
  }
  return new Set([...gameIds].filter((gameId) => (days.get(gameId)?.size ?? 0) < MIN_FULL_HISTORY_POINTS));
}

export function isFullHistoryCacheFresh(timestamp: string | null): boolean {
  const age = Date.now() - Date.parse(timestamp ?? "");
  return age >= 0 && age < FULL_HISTORY_CACHE_MAX_AGE_MS;
}

export function fullHistoryGameIdsToRefresh(cached: ItadHistoryFile, gameIds: Set<string>): Set<string> {
  const missing = gameIdsMissingHistory(cached.entries, gameIds);
  for (const gameId of gameIds) {
    const timestamp = cached.checkedGames ? cached.checkedGames[gameId] ?? null : cached.timestamp;
    if (!isFullHistoryCacheFresh(timestamp)) missing.add(gameId);
  }
  return missing;
}

async function getFullItadHistory(latest: LatestPrices, gameIds: Set<string>): Promise<ItadHistoryFile> {
  const filePath = itadFullHistoryPath(parseRegion(latest.region));
  const cached = await readJson<ItadHistoryFile>(filePath, emptyItad);
  const missingGameIds = fullHistoryGameIdsToRefresh(cached, gameIds);
  if (!missingGameIds.size) return cached;

  let fetched: ItadHistoryFile;
  try {
    fetched = await fetchItadFullHistoryForGames(latest, missingGameIds);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido al consultar historial completo ITAD";
    return cached.timestamp || cached.entries.length
      ? { ...cached, errors: [...cached.errors, message] }
      : { ...emptyItad, enabled: Boolean(process.env.ITAD_API_KEY), errors: [message] };
  }

  const checkedGames = !fetched.errors.length && fetched.enabled
    ? Object.fromEntries([...missingGameIds].map(gameId => [gameId, new Date().toISOString()]))
    : {};
  const merged = mergeFullHistoryArchive(cached, { ...fetched, checkedGames });
  await writeHistoryCacheBestEffort(filePath, merged);
  return merged;
}

async function writeHistoryCacheBestEffort(filePath: string, data: ItadHistoryFile): Promise<void> {
  // Vercel uses the fetch cache; durable JSON imports are written by the bounded worker.
  if (process.env.VERCEL && process.env.GLITCHPRICE_PUBLIC_CACHE_SOURCE !== "operational") return;
  try {
    await writeJson(filePath, data);
  } catch (error) {
    console.error("[history] failed to persist ITAD history cache", {
      key: filePath,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

function filterEntriesByGameIds(entries: PriceHistoryEntry[], gameIds: Set<string> | undefined): PriceHistoryEntry[] {
  if (!gameIds) return entries;
  return entries.filter((entry) => gameIds.has(entry.gameId));
}

function filterCompatibleOwnEntries(entries: PriceHistoryEntry[], latest: LatestPrices): PriceHistoryEntry[] {
  const displayCurrency = latest.currency ?? "ARS";
  return entries.filter((entry) => {
    const currency = entry.originalCurrency?.toUpperCase() ?? null;
    if (entry.store === "microsoft") return currency === displayCurrency;
    return currency === displayCurrency || currency === "USD";
  });
}

function normalizeHistoricalEntries(entries: PriceHistoryEntry[], latest: LatestPrices): PriceHistoryEntry[] {
  const usdToTarget = latest.usdToTarget ?? latest.usdToArs ?? 0;
  const taxMultiplier = 1 + (latest.digitalVatRate ?? 0);
  if (usdToTarget <= 0) return entries;

  return entries.map((entry) => {
    if (entry.originalCurrency?.toUpperCase() !== "USD" || entry.originalFinalPrice == null || entry.originalFinalPrice <= 0) {
      return entry;
    }
    const expectedFinal = entry.originalFinalPrice * usdToTarget * taxMultiplier;
    const expectedBase = entry.originalBasePrice == null
      ? entry.arsBasePrice
      : entry.originalBasePrice * usdToTarget * taxMultiplier;
    return {
      ...entry,
      arsFinalPrice: Math.round(expectedFinal),
      arsBasePrice: expectedBase == null ? null : Math.round(expectedBase)
    };
  });
}

function mergeHistoryEntries(...groups: PriceHistoryEntry[][]): PriceHistoryEntry[] {
  const byKey = new Map<string, PriceHistoryEntry>();
  for (const group of groups) for (const entry of group) byKey.set(entryKey(entry), entry);
  return [...byKey.values()];
}

async function getItadHistory(latest: LatestPrices, refresh: boolean): Promise<ItadHistoryFile> {
  const filePath = itadHistoryPath(parseRegion(latest.region));
  const cached = await readJson<ItadHistoryFile>(filePath, emptyItad);
  if (!refresh && cached.timestamp) return cached;

  try {
    const result = await fetchItadStoreLows(latest);
    await writeHistoryCacheBestEffort(filePath, result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido al consultar ITAD";
    if (cached.timestamp) return { ...cached, errors: [...cached.errors, message] };
    return { ...emptyItad, enabled: Boolean(process.env.ITAD_API_KEY), errors: [message] };
  }
}

function latestToHistoryEntries(latest: LatestPrices): PriceHistoryEntry[] {
  if (!latest.timestamp) return [];
  const timestamp = latest.timestamp;
  return latest.prices.flatMap((row) =>
    STORES.flatMap((store) => {
      const price = row.prices[store];
      if (!isReliableHistoryPrice(price)) return [];
      return [
        {
          gameId: row.gameId,
          gameTitle: row.gameTitle,
          store,
          timestamp: price.fetchedAt ?? timestamp,
          originalCurrency: price.originalCurrency,
          originalFinalPrice: price.originalFinalPrice,
          originalBasePrice: price.originalBasePrice,
          arsFinalPrice: price.arsFinalPrice,
          arsBasePrice: price.arsBasePrice,
          discountPct: price.discountPct,
          url: price.url,
          source: "snapshot" as const,
          priceSource: price.source
        }
      ];
    })
  );
}

function buildLowsByGame(entries: PriceHistoryEntry[], latest: LatestPrices): Record<string, Partial<Record<StoreId, HistoricalLow>>> {
  const current = new Map<string, number>();
  for (const row of latest.prices) {
    for (const store of STORES) {
      const price = row.prices[store];
      if (price?.available && price.arsFinalPrice != null) current.set(`${row.gameId}:${store}`, price.arsFinalPrice);
    }
  }

  const lows: Record<string, Partial<Record<StoreId, HistoricalLow>>> = {};
  for (const entry of entries) {
    if (entry.arsFinalPrice == null) continue;
    const currentLow = lows[entry.gameId]?.[entry.store];
    if (currentLow && currentLow.arsFinalPrice != null) {
      const isHigher = currentLow.arsFinalPrice < entry.arsFinalPrice;
      const isEqualOwnOverItad = currentLow.arsFinalPrice === entry.arsFinalPrice && !(currentLow.source === "snapshot" && entry.source === "itad");
      if (isHigher || isEqualOwnOverItad) continue;
    }
    const currentPrice = current.get(`${entry.gameId}:${entry.store}`) ?? null;
    const currentDifferenceArs = currentPrice == null ? null : currentPrice - entry.arsFinalPrice;
    const currentDifferencePct = currentPrice == null || currentPrice <= 0
      ? null
      : entry.arsFinalPrice <= currentPrice
        ? Math.round(((currentPrice - entry.arsFinalPrice) / currentPrice) * 100)
        : Math.round(((entry.arsFinalPrice - currentPrice) / currentPrice) * 100);
    lows[entry.gameId] = {
      ...lows[entry.gameId],
      [entry.store]: {
        ...entry,
        currentDifferenceArs,
        currentDifferencePct
      }
    };
  }
  return lows;
}

function firstTimestamp(entries: PriceHistoryEntry[]): string | null {
  let first: string | null = null;
  for (const entry of entries) if (first == null || entry.timestamp < first) first = entry.timestamp;
  return first;
}

function buildEntriesByGame(entries: PriceHistoryEntry[]): Record<string, PriceHistoryEntry[]> {
  const grouped: Record<string, PriceHistoryEntry[]> = {};
  for (const entry of entries) {
    (grouped[entry.gameId] ??= []).push(entry);
  }
  return Object.fromEntries(
    Object.entries(grouped).map(([gameId, gameEntries]) => [
      gameId,
      gameEntries.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    ])
  );
}

function entryKey(entry: PriceHistoryEntry): string {
  return `${entry.gameId}:${entry.store}:${entry.timestamp}`;
}

function ownHistoryKey(entry: PriceHistoryEntry): string {
  return `${entry.gameId}:${entry.store}:${entryDay(entry.timestamp)}:${entry.originalCurrency}:${entry.originalFinalPrice ?? entry.arsFinalPrice}`;
}

export function compactOwnHistory(entries: PriceHistoryEntry[]): PriceHistoryEntry[] {
  const cutoff = Date.now() - getOwnHistoryRetentionDays() * 24 * 60 * 60 * 1000;
  const byGameStoreDay = new Map<string, PriceHistoryEntry>();
  for (const entry of entries) {
    if (entry.arsFinalPrice == null || entry.arsFinalPrice <= 0) continue;
    const timestamp = Date.parse(entry.timestamp);
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    const key = ownHistoryKey(entry);
    const current = byGameStoreDay.get(key);
    if (!current || timestamp >= Date.parse(current.timestamp)) byGameStoreDay.set(key, entry);
  }
  return [...byGameStoreDay.values()].map(compactSnapshotEntry).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

function compactSnapshotEntry(entry: PriceHistoryEntry): PriceHistoryEntry {
  const compact: PriceHistoryEntry = {
    gameId: entry.gameId,
    store: entry.store,
    timestamp: entry.timestamp,
    originalCurrency: entry.originalCurrency ?? null,
    originalFinalPrice: entry.originalFinalPrice ?? null,
    originalBasePrice: entry.originalBasePrice ?? null,
    arsFinalPrice: entry.arsFinalPrice ?? null,
    arsBasePrice: entry.arsBasePrice ?? null,
    discountPct: entry.discountPct ?? null,
    source: "snapshot",
    ...(entry.priceSource ? { priceSource: entry.priceSource } : {})
  };
  return compact;
}

function entryDay(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? timestamp.slice(0, 10) : date.toISOString().slice(0, 10);
}

function getOwnHistoryRetentionDays(): number {
  const parsed = Number(process.env.PRICE_HISTORY_RETENTION_DAYS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_OWN_HISTORY_RETENTION_DAYS;
}

function parseRegion(value: string | undefined): RegionId {
  return REGIONS.some((region) => region.id === value) ? (value as RegionId) : DEFAULT_REGION;
}

function priceHistoryPath(region: RegionId): string {
  return dataPath("generated", region === "AR" ? "price-history.json" : `price-history-${region}.json`);
}

function itadHistoryPath(region: RegionId): string {
  return dataPath("generated", region === "AR" ? "itad-history.json" : `itad-history-${region}.json`);
}

function itadFullHistoryPath(region: RegionId): string {
  return dataPath("generated", region === "AR" ? "itad-full-history.json" : `itad-full-history-${region}.json`);
}
