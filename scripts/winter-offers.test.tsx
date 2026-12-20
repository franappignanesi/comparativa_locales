import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { getActiveOfferSeason, OFFER_SEASONS, offerCampaignId, offerSeasonForFilter } from "../src/lib/seasonal-offers";
import { activeCatalogFilter, steamIdentity, steamOfferScore } from "../src/lib/autumn-offers";
import { AutumnLeaves } from "../src/app/components/AutumnLeaves";
import { AutumnLeafBudget } from "../src/app/components/AutumnLeafBudget";
import { MobilePrimaryNav } from "../src/app/components/MobilePrimaryNav";
import { CommunityOffers, OfferVoteButton } from "../src/app/components/CommunityOffers";
import { getGameSample, withSeasonalGames } from "../src/lib/sample-builder";
import { filterAndSortRows } from "../src/lib/catalog";
import { OFFER_CAMPAIGN } from "../src/lib/community-offer-store";
import type { AnalysisSummary } from "../src/lib/analysis";
import type { GameSample, LatestPrices, SampleGame } from "../src/lib/types";

test("winter preserves the original ten, appends the nine curated additions and resolves every Steam identity", async () => {
  const season = getActiveOfferSeason()!;
  assert.equal(season.id, "winter");
  assert.equal(season.videoId, null);
  assert.equal(season.selection.length, 19);
  assert.equal(season.selection[0].title, "Resident Evil Requiem");
  assert.equal(season.selection[9].title, "Sons Of The Forest");
  assert.deepEqual(season.selection.slice(10).map(item => item.steamAppId), [3768760, 2288340, 2215430, 1426210, 287700, 612880, 218620, 247080, 1082430]);
  assert.equal(new Set(season.selection.map(steamIdentity)).size, season.selection.length);
  const sample = await getGameSample();
  assert.deepEqual(season.selection.filter(item => !sample.broadSample.some(game => steamIdentity(game.identifiers) === steamIdentity(item))), []);
});

test("ACE COMBAT 8 survives an older catalog cache without duplicate games or guessed store mappings", async () => {
  const sample = await getGameSample();
  const old = { ...sample, broadSample: sample.broadSample.filter(game => game.identifiers.steamAppId !== 2288340) };
  const restored = withSeasonalGames(old);
  const added = restored.broadSample.filter(game => game.identifiers.steamAppId === 2288340);
  assert.equal(added.length, 1);
  assert.equal(added[0].title, "ACE COMBAT 8: WINGS OF THEVE");
  assert.deepEqual(added[0].identifiers, { steamAppId: 2288340 });
  assert.equal(withSeasonalGames(restored).broadSample.filter(game => game.identifiers.steamAppId === 2288340).length, 1);
});

test("winter campaigns isolate votes from autumn and other years without calendar resets", () => {
  assert.equal(OFFER_CAMPAIGN, "steam-winter-2026");
  assert.notEqual(offerCampaignId("winter", 2026), offerCampaignId("winter", 2027));
  assert.notEqual(offerCampaignId("winter", 2026), offerCampaignId("autumn", 2026));
  assert.equal(activeCatalogFilter("invierno"), "invierno");
  assert.equal(activeCatalogFilter("otono"), "todos");
  assert.equal(offerSeasonForFilter("invierno")?.path, "/ofertas-de-invierno");
  assert.equal(offerSeasonForFilter("todos"), null);
  assert.equal(OFFER_SEASONS.autumn.videoId, "9j-vlNXnpV4");
});

test("winter offers filter and sort only fresh Steam discounts", () => {
  const make = (id: string, steamDiscount: number, epicDiscount: number, stale = false) => ({
    gameId: id, gameTitle: id, prices: {
      steam: { available: true, finalPrice: 10, originalFinalPrice: 10, originalBasePrice: 20, arsFinalPrice: 10, discountPct: steamDiscount, isStale: stale },
      epic: { available: true, originalFinalPrice: 10, finalPrice: 10, arsFinalPrice: 10, discountPct: epicDiscount }
    }
  }) as LatestPrices["prices"][number];
  const rows = [make("steam-sale", 70, 1), make("other-sale", 0, 99), make("stale-sale", 90, 0, true), make("smaller-sale", 30, 99)];
  const sample = { broadSample: rows.map(row => ({ id: row.gameId })), strictSample: [] } as unknown as GameSample;
  const summary = { games: {} } as AnalysisSummary;
  assert.deepEqual(filterAndSortRows(rows, sample, summary, { mode: "broad", filter: "invierno", sort: "descuento" }).map(row => row.gameId), ["steam-sale", "smaller-sale"]);
  assert.deepEqual(filterAndSortRows(rows, sample, summary, { mode: "broad", filter: "invierno", stores: ["epic"] }), []);
  const selected = { notes: "", identifiers: { steamAppId: 3764200 } } as SampleGame;
  assert.ok(steamOfferScore(rows[0], selected, undefined, OFFER_SEASONS.winter.selection) > steamOfferScore(rows[0], selected, undefined, []));
});

test("winter renders snow and trees with a reusable accessible five-vote budget", () => {
  const snow = renderToStaticMarkup(<AutumnLeaves winter />);
  assert.match(snow, /winterSnowfall/);
  assert.match(snow, /lucide-snowflake/);
  assert.doesNotMatch(snow, /lucide-leaf/);
  const nav = renderToStaticMarkup(<MobilePrimaryNav current="winter" />);
  assert.match(nav, /href="\/ofertas-de-invierno"/);
  assert.match(nav, /aria-current="page"/);
  const vote = renderToStaticMarkup(<OfferVoteButton voted count={2} onVote={() => {}} />);
  assert.match(vote, /lucide-tree-pine/);
  assert.match(vote, /aria-pressed="true"/);
  const budget = renderToStaticMarkup(<AutumnLeafBudget userSub="test" votes={["one", "two"]} ready />);
  assert.match(budget, /3\/5/);
  assert.match(budget, /Arbolitos de Navidad disponibles/);
});

test("community rail caps winter offers at ten and explains tree voting", () => {
  const games = Array.from({ length: 12 }, (_, i) => ({ gameId: `game-${i}`, title: `Game ${i}`, votes: 12 - i, discount: 50, price: 5, currency: "USD" }));
  const state = { data: { games, counts: {} }, votes: [], ready: true, loading: false, error: "", pending: null, toggle: async () => {}, refresh: () => {} };
  const html = renderToStaticMarkup(<CommunityOffers state={state} loggedIn enabled onOpen={() => {}} />);
  assert.match(html, /cinco arbolitos/);
  assert.equal((html.match(/class="communityGame"/g) ?? []).length, 10);
  assert.doesNotMatch(html, /Game 10|Game 11/);
});
