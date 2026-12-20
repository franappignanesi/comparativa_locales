import { dataPath, writeJson } from "./cache";
import { getPriceHistoryReport } from "./history";
import { getLatestPrices } from "./prices";
import { DEFAULT_REGION, REGIONS, type RegionId } from "./regions";
import { getAllUsersWithWishlists, getNotificationSettings, getWishlist, type NotificationSettings, type StoredWishlistItem } from "./user-store";
import type { StoredUser } from "./user-store";
import { sendEmailAlerts, sendWebPushAlerts } from "./notification-channels";
import { claimNotificationDelivery } from "./notification-delivery-store";
import type { LatestPrices, PriceHistoryEntry, PriceHistoryReport, StoreId } from "./types";
import { STORES } from "./types";
import { enqueueDiscordWishlist } from "./discord-notifications";
import { alertNotificationPrice, filterWishlistNotifications, rearmWishlistNotifications, recordWishlistNotifications } from "./wishlist-notification-state";
import { correctLatestStoreIdentities, correctStoreHistoryEntries } from "./store-identity-corrections";

export type WishlistAlertType = "price_drop" | "below_usd" | "historical_low";

export type WishlistAlert = {
  userId: string;
  region: RegionId;
  gameId: string;
  gameTitle: string;
  store: StoreId;
  type: WishlistAlertType;
  message: string;
  triggeredAt: string;
  currentOfficialPrice: number | null;
  currentCurrency: string | null;
  currentArsPrice: number | null;
  previousArsPrice?: number | null;
  thresholdUsd?: number | null;
};

export type WishlistAlertReport = {
  timestamp: string;
  alerts: WishlistAlert[];
  usersChecked: number;
  regionsChecked: RegionId[];
  delivered: {
    email: number;
    webPush: number;
  };
};

const STORE_LABELS: Record<StoreId, string> = {
  steam: "Steam",
  epic: "Epic",
  gog: "GOG",
  humble: "Humble",
  microsoft: "Microsoft"
};

export async function getWishlistAlertsForUser(userId: string, region: RegionId = DEFAULT_REGION): Promise<WishlistAlert[]> {
  const wishlist = await getWishlist(userId);
  return evaluateWishlistAlerts(userId, wishlist, region);
}

export async function evaluateAllWishlistAlerts(regions: RegionId[] = REGIONS.map((region) => region.id)): Promise<WishlistAlertReport> {
  const users = await getAllUsersWithWishlists();
  const alerts: WishlistAlert[] = [];
  const delivered = { email: 0, webPush: 0 };
  let discordQueued = 0;
  const allowedRegions = new Set(regions.length ? regions : [DEFAULT_REGION]);
  const regionsChecked = new Set<RegionId>();

  for (const { user, wishlist } of users) {
    const settings = user.notificationSettings ?? (await getNotificationSettings(user.sub));
    const region = settings.preferredRegion;
    if (!allowedRegions.has(region)) continue;
    regionsChecked.add(region);
    const userAlerts = await evaluateWishlistAlerts(user.sub, wishlist, region, settings);
    alerts.push(...userAlerts);
    const latest = await getLatestPrices({ region });
    const rows = new Map(latest.prices.map(row => [row.gameId, row]));
    const stores = settings.enabledStores.length ? settings.enabledStores : STORES;
    const observedIds = wishlist.filter(item => item.notificationEnabled && stores.every(store => {
      const price = rows.get(item.gameId)?.prices[store];
      const age = Date.now() - Date.parse(price?.fetchedAt ?? latest.timestamp ?? "");
      return price && !price.isStale && Number.isFinite(age) && age >= -300000 && age <= 48 * 3600000 &&
        (!price.available || price.originalFinalPrice != null);
    })).map(item => item.gameId);
    await rearmWishlistNotifications(user.sub, userAlerts.map(alert => alert.gameId), observedIds);
    const userDelivered = await deliverAlerts(user, userAlerts, settings);
    delivered.email += userDelivered.email;
    delivered.webPush += userDelivered.webPush;
    try { discordQueued += await enqueueDiscordWishlist({ ...user, notificationSettings: settings }, userAlerts); }
    catch { console.error("[discord] Could not queue wishlist digest; email/push unaffected"); }
  }
  const report = {
    timestamp: new Date().toISOString(),
    alerts,
    usersChecked: users.length,
    regionsChecked: [...regionsChecked],
    delivered,
    discordQueued
  };
  await writeJson(dataPath("generated", "wishlist-alerts.json"), report);
  return report;
}

async function evaluateWishlistAlerts(
  userId: string,
  wishlist: StoredWishlistItem[],
  region: RegionId,
  notificationSettings?: NotificationSettings
): Promise<WishlistAlert[]> {
  const enabledWishlist = wishlist.filter((item) => item.notificationEnabled);
  if (!enabledWishlist.length) return [];
  const settings = notificationSettings ?? (await getNotificationSettings(userId));
  const enabledStores = new Set(settings.enabledStores?.length ? settings.enabledStores : STORES);

  const latest = await getLatestPrices({ region });
  const gameIds = new Set(enabledWishlist.map((item) => item.gameId));
  const history = await getPriceHistoryReport(latest, { gameIds });
  return evaluateWishlistPriceAlerts(userId, enabledWishlist, region, latest, history, enabledStores);
}

export function evaluateWishlistPriceAlerts(
  userId: string,
  enabledWishlist: StoredWishlistItem[],
  region: RegionId,
  latest: LatestPrices,
  history: PriceHistoryReport,
  enabledStores: ReadonlySet<StoreId>
): WishlistAlert[] {
  latest = correctLatestStoreIdentities(latest);
  const rowsById = new Map(latest.prices.map((row) => [row.gameId, row]));
  const alerts: WishlistAlert[] = [];

  for (const item of enabledWishlist) {
    const row = rowsById.get(item.gameId);
    if (!row) continue;
    const entries = correctStoreHistoryEntries(history.entriesByGame[item.gameId] ?? [], latest);
    const preferences = item.notificationPreferences;
    for (const store of STORES) {
      if (!enabledStores.has(store)) continue;
      const price = row.prices[store];
      if (!price?.available || price.isStale || price.isEstimated || price.arsFinalPrice == null) continue;

      if (preferences.priceDrop) {
        const previous = findPreviousSnapshot(entries, store, latest);
        if (previous?.arsFinalPrice != null && previous.arsFinalPrice > price.arsFinalPrice) {
          const pctRaw = (1 - price.arsFinalPrice / previous.arsFinalPrice) * 100;
          if (pctRaw >= 1) {
            const pct = Math.floor(pctRaw);
            alerts.push(buildAlert(userId, region, row, store, "price_drop", `Bajó ${pct}% en ${STORE_LABELS[store]}`, price, previous.arsFinalPrice));
          }
        }
      }

      if (preferences.belowUsd && preferences.belowUsdValue != null && (price.usdFinalPrice ?? Infinity) <= preferences.belowUsdValue) {
        alerts.push(
          buildAlert(
            userId,
            region,
            row,
            store,
            "below_usd",
            `Está en USD ${formatUsd(preferences.belowUsdValue)} o menos en ${STORE_LABELS[store]}`,
            price,
            null,
            preferences.belowUsdValue
          )
        );
      }

      if (preferences.historicalLow && equalsOrBreaksPreviousLow(entries, store, latest, price.arsFinalPrice)) {
        alerts.push(buildAlert(userId, region, row, store, "historical_low", `Igualó/perforó el mínimo histórico en ${STORE_LABELS[store]}`, price));
      }
    }
  }

  return dedupeAlerts(alerts);
}

async function deliverAlerts(user: StoredUser, alerts: WishlistAlert[], notificationSettings?: NotificationSettings): Promise<{ email: number; webPush: number }> {
  if (!alerts.length) return { email: 0, webPush: 0 };
  const settings = notificationSettings ?? user.notificationSettings ?? (await getNotificationSettings(user.sub));
  let email = 0;
  let webPush = 0;

  if (settings.email && process.env.RESEND_API_KEY) {
    const claimed = await claimAlerts("email", user.sub, alerts);
    email = await sendEmailAlerts(user, claimed);
    if (email) await recordWishlistNotifications("email", user.sub, claimed.map(alertNotificationPrice));
  }
  if (settings.webPush && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    const claimed = await claimAlerts("web_push", user.sub, alerts);
    webPush = await sendWebPushAlerts(user, claimed);
    if (webPush) await recordWishlistNotifications("web_push", user.sub, claimed.map(alertNotificationPrice));
  }
  return { email, webPush };
}

async function claimAlerts(channel: "email" | "web_push", userSub: string, alerts: WishlistAlert[]): Promise<WishlistAlert[]> {
  const claimed: WishlistAlert[] = [];
  const filtered = await filterWishlistNotifications(channel, userSub, alerts);
  for (const alert of filtered.alerts) {
    const ok = await claimNotificationDelivery({
      channel,
      userSub,
      region: alert.region,
      gameId: alert.gameId,
      store: alert.store,
      type: alert.type,
      currentCurrency: alert.currentCurrency,
      currentOfficialPrice: alert.currentOfficialPrice,
      thresholdUsd: alert.thresholdUsd,
      deliveryCycle: filtered.states.get(alert.gameId)?.sentAt
    });
    if (ok) claimed.push(alert);
  }
  return claimed;
}

function findPreviousSnapshot(entries: PriceHistoryEntry[], store: StoreId, latest: LatestPrices): PriceHistoryEntry | null {
  const latestTime = latest.timestamp ? Date.parse(latest.timestamp) : Date.now();
  return (
    entries
      .filter((entry) => entry.store === store && entry.source === "snapshot" && entry.arsFinalPrice != null && Date.parse(entry.timestamp) < latestTime)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0] ?? null
  );
}

function equalsOrBreaksPreviousLow(entries: PriceHistoryEntry[], store: StoreId, latest: LatestPrices, current: number): boolean {
  const latestTime = latest.timestamp ? Date.parse(latest.timestamp) : Date.now();
  const previousValues = entries
    .filter((entry) => entry.store === store && entry.arsFinalPrice != null && Date.parse(entry.timestamp) < latestTime)
    .map((entry) => entry.arsFinalPrice as number);
  if (!previousValues.length) return false;
  return current <= Math.min(...previousValues);
}

function buildAlert(
  userId: string,
  region: RegionId,
  row: LatestPrices["prices"][number],
  store: StoreId,
  type: WishlistAlertType,
  message: string,
  price: NonNullable<LatestPrices["prices"][number]["prices"][StoreId]>,
  previousArsPrice: number | null = null,
  thresholdUsd: number | null = null
): WishlistAlert {
  return {
    userId,
    region,
    gameId: row.gameId,
    gameTitle: row.gameTitle,
    store,
    type,
    message,
    triggeredAt: new Date().toISOString(),
    currentOfficialPrice: price.originalFinalPrice,
    currentCurrency: price.originalCurrency,
    currentArsPrice: price.arsFinalPrice,
    previousArsPrice,
    thresholdUsd
  };
}

function dedupeAlerts(alerts: WishlistAlert[]): WishlistAlert[] {
  const priority: Record<WishlistAlertType, number> = {
    price_drop: 3,
    historical_low: 2,
    below_usd: 1
  };
  const byGame = new Map<string, WishlistAlert>();
  for (const alert of alerts) {
    const existing = byGame.get(alert.gameId);
    if (!existing || priority[alert.type] > priority[existing.type]) byGame.set(alert.gameId, alert);
  }
  return [...byGame.values()];
}

function formatUsd(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
