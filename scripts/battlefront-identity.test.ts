import assert from "node:assert/strict";
import test from "node:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { gzipSync, gunzipSync } from "node:zlib";
import { applyDiscoveredMicrosoftGames } from "../src/lib/microsoft-discovery";
import { fetchStorePrice, hasMicrosoftPcPurchase, selectMicrosoftSearchResult } from "../src/lib/stores/microsoft";
import { correctLatestStoreIdentities, correctMicrosoftIdentity, correctStoreHistoryEntries, rejectedMicrosoftMatch } from "../src/lib/store-identity-corrections";
import { normalizePrice } from "../src/lib/normalize";
import { evaluateWishlistPriceAlerts } from "../src/lib/wishlist-alerts";
import { discordDmOffersValid } from "../src/lib/discord-dm-validation";
import { buildHistoryRuntime } from "./build-history-runtime";
import { historyBucket } from "../src/lib/history-runtime";
import type { GameSample, LatestPrices, PriceHistoryEntry, PriceHistoryReport, SampleGame, StoreId } from "../src/lib/types";
import type { StoredWishlistItem } from "../src/lib/user-store";
import type { DiscordJob } from "../src/lib/discord-store";

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const id = "star-wars-battlefront-ii";
const classicId = "star-wars-battlefront-ii-classic-2005";
const sku = "BPV56ZX2B8PJ";
const url = `https://www.xbox.com/es-AR/games/store/star-wars-battlefront-ii/${sku}`;
const now = new Date().toISOString();
const yesterday = new Date(Date.now() - 86400000).toISOString();
const game = (steamAppId = 1237950): SampleGame => ({ id: steamAppId === 6060 ? classicId : id,
  title: "STAR WARS Battlefront II", edition: "standard", category: "AAA viejo", releaseYear: steamAppId === 6060 ? 2005 : 2017,
  notes: "", confidence: "high", identifiers: { steamAppId, microsoftProductId: sku, microsoftUrl: url },
  expectedStores: ["steam", "microsoft"], availableStores: ["steam", "microsoft"], missingStores: ["epic", "gog", "humble"], comparisonStatus: "missing_some_stores" });
const sample = (): GameSample => ({ timestamp: now, broadSample: [game(), game(6060)], strictSample: [], rejected: [], storeCoverage: {}, missingByStore: {}, categoryCoverage: {} });
const price = (store: StoreId, finalPrice: number, link: string) => normalizePrice({ store, title: "STAR WARS Battlefront II", available: true,
  currency: store === "steam" ? "USD" : "ARS", finalPrice, basePrice: finalPrice * 2, discountPct: 50, url: link,
  raw: null, source: "live", fetchedAt: now }, { usdToArs: 2000, usdToTarget: 2000, currency: "ARS", locale: "es-AR", region: "AR", source: "fixture", timestamp: now });
const latest = (): LatestPrices => ({ timestamp: now, region: "AR", currency: "ARS", usdToArs: 2000, prices: [1237950, 6060].map(app => ({
  gameId: app === 6060 ? classicId : id, gameTitle: "STAR WARS Battlefront II", category: "AAA viejo", releaseYear: app === 6060 ? 2005 : 2017,
  comparisonStatus: "missing_some_stores", prices: { steam: price("steam", 3.99, `https://store.steampowered.com/app/${app}`), microsoft: price("microsoft", 67.05, url) }
})), errors: [] });
const point = (gameId: string, store: StoreId, link?: string): PriceHistoryEntry => ({ gameId, store, timestamp: yesterday,
  originalCurrency: store === "steam" ? "USD" : "ARS", originalFinalPrice: 149, originalBasePrice: 149,
  arsFinalPrice: 180, arsBasePrice: 180, discountPct: 0, url: link, source: "snapshot" });
const item = (gameId: string): StoredWishlistItem => ({ gameId, title: "Battlefront II", category: "AAA viejo", releaseYear: 2017, addedAt: yesterday,
  notificationEnabled: true, notificationPreferences: { priceDrop: true, historicalLow: true, belowUsd: true, belowUsdValue: 10 } });

test("three-ID regression: PC support and identical names cannot link Steam 1237950 to Microsoft BPV56ZX2B8PJ (Steam 6060)", async () => {
  const result = { ProductId: sku, Title: "STAR WARS Battlefront II", CardActions: ["Purchase"], ProductFamilyName: "Games" };
  const pc = { ProductType: "Game", DisplaySkuAvailabilities: [{ Sku: { Properties: { Packages: [{ PlatformDependencies: [{ PlatformName: "Windows.Desktop" }] }] } },
    Availabilities: [{ Actions: ["Purchase"], Conditions: { ClientConditions: { AllowedPlatforms: [{ PlatformName: "Windows.Desktop" }] } },
      OrderManagementData: { Price: { MSRP: 149, ListPrice: 67.05, CurrencyCode: "ARS" } } }] }] };
  assert.equal(hasMicrosoftPcPurchase(pc), true);
  assert.equal(selectMicrosoftSearchResult(game(), [result]), null);
  assert.equal(selectMicrosoftSearchResult(game(6060), [result])?.ProductId, sku);
  assert.equal(rejectedMicrosoftMatch(game(), sku.toLowerCase()), true);
  assert.equal(rejectedMicrosoftMatch(game(6060), sku), false);
  const corrected = correctMicrosoftIdentity(game());
  assert.equal(corrected.identifiers.microsoftProductId, undefined);
  assert.equal(corrected.identifiers.microsoftUrl, undefined);
  assert.ok(!corrected.availableStores.includes("microsoft"));
  assert.ok(corrected.missingStores.includes("microsoft"));
  assert.equal(correctMicrosoftIdentity({ ...game(), identifiers: { steamAppId: 1237950, microsoftUrl: url } }).identifiers.microsoftUrl, undefined);
  assert.deepEqual(correctMicrosoftIdentity(game(6060)), game(6060));
  const state = { matches: { [id]: sku, [classicId]: sku }, checkedAt: {} };
  const discovered = applyDiscoveredMicrosoftGames(sample(), state);
  assert.equal(discovered.broadSample[0].identifiers.microsoftProductId, undefined);
  assert.equal(discovered.broadSample[1].identifiers.microsoftProductId, sku);
  assert.equal(discovered.storeCoverage.microsoft, 1);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw Error("A rejected SKU must never be fetched"); };
    assert.equal((await fetchStorePrice(game())).available, false);
    assert.match((await fetchStorePrice(game())).error!, /Edition mismatch/);
  } finally { globalThis.fetch = originalFetch; }
});

test("cached prices and history lose only the wrong association; the classic and other Microsoft identities survive", () => {
  const before = latest();
  const corrected = correctLatestStoreIdentities(before);
  assert.equal(corrected.prices[0].prices.microsoft, undefined);
  assert.equal(corrected.prices[0].prices.steam, before.prices[0].prices.steam);
  assert.equal(corrected.prices[1], before.prices[1]);
  assert.equal(before.prices[0].prices.microsoft?.url, url);
  assert.equal(correctLatestStoreIdentities(corrected), corrected);
  const otherProduct = { ...before.prices[0], prices: { ...before.prices[0].prices, microsoft: { ...before.prices[0].prices.microsoft!, url: "https://www.xbox.com/games/store/test/TESTSKU00001" } } };
  // Synthetic control, not a proposed replacement SKU.
  assert.equal(correctLatestStoreIdentities({ ...before, prices: [otherProduct] }).prices[0], otherProduct);
  const history = [point(id, "microsoft", url), point(id, "microsoft"), point(id, "steam"), point(classicId, "microsoft", url), point("unrelated", "microsoft")];
  assert.deepEqual(correctStoreHistoryEntries(history, before), history.slice(2));
  assert.equal(correctStoreHistoryEntries([point(id, "microsoft", otherProduct.prices.microsoft.url)], before).length, 1);
});

test("the wrong price cannot trigger any wishlist condition or validate an already queued Discord DM", () => {
  const before = latest();
  const history = { entriesByGame: { [id]: [point(id, "microsoft")], [classicId]: [point(classicId, "microsoft", url)] } } as unknown as PriceHistoryReport;
  const alerts = evaluateWishlistPriceAlerts("test", [item(id), item(classicId)], "AR", before, history, new Set(["microsoft"]));
  assert.equal(alerts.some(alert => alert.gameId === id), false);
  assert.ok(alerts.some(alert => alert.gameId === classicId));
  for (const condition of ["priceDrop", "historicalLow", "belowUsd"] as const) {
    const wish = [item(id), item(classicId)].map(entry => ({ ...entry, notificationPreferences: {
      priceDrop: false, historicalLow: false, belowUsd: false, belowUsdValue: 10, [condition]: true
    } }));
    const single = evaluateWishlistPriceAlerts("test", wish, "AR", before, history, new Set(["microsoft"]));
    assert.equal(single.length, 1);
    assert.equal(single[0].gameId, classicId);
  }
  const job = (gameId: string) => ({ payload: { prices: [{ gameId, store: "microsoft", type: "below_usd", thresholdUsd: 10, currency: "ARS", price: 67.05 }] } }) as DiscordJob;
  const settings = { email: false, webPush: false, discord: true, enabledStores: ["microsoft" as const], preferredRegion: "AR" as const };
  assert.equal(discordDmOffersValid(job(id), settings, [item(id)], before), false);
  assert.equal(discordDmOffersValid(job(classicId), settings, [item(classicId)], before), true);
});

test("dirty caches are safe in the actual SEO ficha, winter catalog, indexed and full histories, and Discord price loader", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "barateam-battlefront-"));
  try {
    const generated = path.join(root, "data", "generated");
    await fs.mkdir(generated, { recursive: true });
    await fs.writeFile(path.join(generated, "game-sample.json"), JSON.stringify(sample()));
    await fs.writeFile(path.join(generated, "latest-prices.json"), JSON.stringify(latest()));
    const own = [point(id, "microsoft"), point(id, "microsoft", url), point(id, "steam"), point(classicId, "microsoft", url)];
    const archive = JSON.stringify({ timestamp: now, entries: own });
    await fs.writeFile(path.join(generated, "price-history.json"), archive);
    for (const name of ["itad-history", "itad-full-history"]) await fs.writeFile(path.join(generated, `${name}.json`), JSON.stringify({ timestamp: now, enabled: true, source: "fixture", matchedGames: 2, errors: [], entries: own.map(entry => ({ ...entry, source: "itad" })) }));
    const [built] = await buildHistoryRuntime(generated);
    assert.equal(built.counts.own, 2);
    assert.equal(await fs.readFile(path.join(generated, "price-history.json"), "utf8"), archive);
    // Simulate an index built before the correction: both summary minima and
    // on-demand buckets still carry the known bad and unattributed records.
    for (const name of ["summary", historyBucket(id)]) {
      const file = path.join(generated, "history-runtime", "AR", `${name}.json.gz`);
      const block = JSON.parse(gunzipSync(await fs.readFile(file)).toString("utf8"));
      for (const part of ["own", "itad", "full"]) block[part].push(...own.slice(0, 2));
      await fs.writeFile(file, gzipSync(JSON.stringify(block)));
    }
    const module = (name: string) => JSON.stringify(path.resolve(`src/lib/${name}.ts`));
    const code = `(async()=>{
      const {getGameSeoData}=require(${module("game-seo")});
      const {getCatalogPage}=require(${module("catalog")});
      const {getLatestPrices}=require(${module("prices")});
      const {getPriceHistoryReport}=require(${module("history")});
      const {readDiscordPrices}=require(${module("discord-notifications")});
      const ficha=await getGameSeoData(${JSON.stringify(id)});
      const winter=await getCatalogPage({gameId:${JSON.stringify(id)},filter:'invierno',sort:'relevancia',useCachedExchangeRate:true});
      const latest=await getLatestPrices({useCachedExchangeRate:true});
      const full=await getPriceHistoryReport(latest,{gameIds:new Set([${JSON.stringify(id)},${JSON.stringify(classicId)}]),includeFullItad:true});
      const summary=await getPriceHistoryReport(latest,{summaryOnly:true});
      const discord=await readDiscordPrices('AR');
      console.log(JSON.stringify({ficha,winter,full,summary,discord}));
    })().catch(e=>{console.error(e);process.exit(1)});`;
    const { stdout } = await exec(process.execPath, ["--require", require.resolve("tsx/cjs"), "-e", code], { cwd: root,
      env: { ...process.env, VERCEL: "1", POSTGRES_URL: "", DATABASE_URL: "", MYSQL_URL: "", ITAD_API_KEY: "", GLITCHPRICE_PUBLIC_CACHE_SOURCE: "file" }, maxBuffer: 5 * 1024 * 1024 });
    const result = JSON.parse(stdout);
    assert.ok(result.ficha.offers.length);
    assert.equal(result.ficha.offers.some((offer: { store: string }) => offer.store === "microsoft"), false);
    assert.equal(result.winter.latest.prices[0].prices.microsoft, undefined);
    assert.equal(result.winter.analysis.broad.games[id].winner, "steam");
    for (const report of [result.full, result.summary, result.winter.history]) {
      assert.equal(report.lowsByGame[id].microsoft, undefined);
      assert.ok(report.lowsByGame[id].steam);
    }
    assert.equal(result.full.entriesByGame[id].some((entry: PriceHistoryEntry) => entry.store === "microsoft"), false);
    assert.ok(result.full.lowsByGame[classicId].microsoft);
    assert.equal(result.discord.prices.find((row: { gameId: string }) => row.gameId === id).prices.microsoft, undefined);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("compaction preserves Microsoft product provenance and the index retains an explicit different-SKU observation", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "barateam-battlefront-compact-"));
  try {
    const generated = path.join(root, "data/generated");
    await fs.mkdir(generated, { recursive: true });
    const otherSku = "https://www.xbox.com/games/store/test/TESTSKU00001";
    const explicit = point(id, "microsoft", otherSku);
    const entries = [point(id, "microsoft"), point(id, "microsoft", url), explicit];
    await fs.writeFile(path.join(generated, "price-history.json"), JSON.stringify({ timestamp: now, entries }));
    await exec(process.execPath, ["--require", require.resolve("tsx/cjs"), path.resolve("scripts/compact-price-history.ts")], {
      cwd: root, env: { ...process.env, POSTGRES_URL: "", DATABASE_URL: "", PRICE_HISTORY_GZIP_ONLY: "1", GLITCHPRICE_PUBLIC_CACHE_SOURCE: "file" }
    });
    const archive = JSON.parse(gunzipSync(await fs.readFile(path.join(generated, "price-history.json.gz"))).toString("utf8"));
    assert.equal(archive.entries[1].url, url);
    assert.equal(archive.entries[2].url, otherSku);
    const [built] = await buildHistoryRuntime(generated);
    assert.equal(built.counts.own, 1);
    const summary = JSON.parse(gunzipSync(await fs.readFile(path.join(generated, "history-runtime/AR/summary.json.gz"))).toString("utf8"));
    assert.equal(summary.own[0].url, otherSku);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
