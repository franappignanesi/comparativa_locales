import type { LatestPrices, PriceHistoryEntry, SampleGame } from "./types";

// Same title and PC support, different games: DICE (1237950) vs Pandemic (6060).
const BATTLEFRONT_2017 = 1237950;
const CLASSIC_MICROSOFT_SKU = "BPV56ZX2B8PJ";
const BATTLEFRONT_2017_ID = "star-wars-battlefront-ii";

type GameIdentity = { id?: string; identifiers?: { steamAppId?: number | null } };

export function rejectedMicrosoftMatch(game: GameIdentity, productId: string | null | undefined): boolean {
  return isBattlefront2017(game) && productId?.toUpperCase() === CLASSIC_MICROSOFT_SKU;
}

function isBattlefront2017(game: GameIdentity): boolean {
  return game.identifiers?.steamAppId != null
    ? game.identifiers.steamAppId === BATTLEFRONT_2017
    : game.id === BATTLEFRONT_2017_ID;
}

function hasClassicSku(url: string | null | undefined): boolean {
  return /\bBPV56ZX2B8PJ\b/i.test(url ?? "");
}

export function correctMicrosoftIdentity(game: SampleGame): SampleGame {
  if (!isBattlefront2017(game) || !(
    rejectedMicrosoftMatch(game, game.identifiers.microsoftProductId) || hasClassicSku(game.identifiers.microsoftUrl)
  )) return game;
  const identifiers = { ...game.identifiers };
  if (rejectedMicrosoftMatch(game, identifiers.microsoftProductId)) delete identifiers.microsoftProductId;
  if (hasClassicSku(identifiers.microsoftUrl)) delete identifiers.microsoftUrl;
  if (identifiers.microsoftProductId || identifiers.microsoftUrl) return { ...game, identifiers };
  return { ...game, identifiers,
    expectedStores: game.expectedStores.filter(store => store !== "microsoft"),
    availableStores: game.availableStores.filter(store => store !== "microsoft"),
    missingStores: [...new Set([...game.missingStores, "microsoft" as const])],
    comparisonStatus: game.comparisonStatus === "valid_all_stores" ? "missing_some_stores" : game.comparisonStatus };
}

function rowIdentity(row: LatestPrices["prices"][number]): GameIdentity {
  const app = row.prices.steam?.url?.match(/^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/i)?.[1];
  return { id: row.gameId, identifiers: { steamAppId: app ? Number(app) : undefined } };
}

export function correctLatestStoreIdentities(latest: LatestPrices): LatestPrices {
  let changed = false;
  const prices = latest.prices.map(row => {
    const price = row.prices.microsoft;
    if (!price || !isBattlefront2017(rowIdentity(row)) || price.url && !hasClassicSku(price.url)) return row;
    changed = true;
    const stores = { ...row.prices };
    delete stores.microsoft;
    return { ...row, prices: stores };
  });
  return changed ? { ...latest, prices } : latest;
}

export function correctStoreHistoryEntries(entries: PriceHistoryEntry[], latest: Pick<LatestPrices, "prices"> = { prices: [] }): PriceHistoryEntry[] {
  const affectedIds = new Set([BATTLEFRONT_2017_ID]);
  for (const row of latest.prices) {
    if (isBattlefront2017(rowIdentity(row))) affectedIds.add(row.gameId);
    else affectedIds.delete(row.gameId);
  }
  // Legacy compaction removed SKU URLs. Quarantine unattributed observations of
  // this known bad mapping; retain explicit observations from other products.
  return entries.filter(entry => entry.store !== "microsoft" || !affectedIds.has(entry.gameId) || Boolean(entry.url && !hasClassicSku(entry.url)));
}
