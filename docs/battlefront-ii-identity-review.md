# Battlefront II: Microsoft Identity Correction

## Scope

- Reject only Steam app `1237950` (DICE, 2017) paired with Microsoft SKU
  `BPV56ZX2B8PJ` (Pandemic's classic, Steam app `6060`). PC support and title
  equality do not establish identity.
- No replacement SKU, no reassignment to the classic, and no Microsoft-wide
  disablement. Other Microsoft mappings, including the classic's control fixture,
  remain valid.
- Reject the pair at discovery/fetch and when reading existing price caches.
  Microsoft refreshes cannot resurrect it from a preserved stale price.

## Public Data Audit Before Correction

The Argentina catalog reported Microsoft ARS 67.05 for the 2017 game, with URL
ending in `BPV56ZX2B8PJ`. The same amount was the Microsoft historical minimum
(ARS 81 with tax), while Steam reported USD 3.99 for app `1237950`.

The full history response contained 28 Microsoft observations from November 20
through December 19, 2026. Only one retained a URL; legacy compaction had removed
the product identity from the remaining records. These observations can influence
historical-low and price-drop conditions; the current wrong price can also satisfy
a USD threshold.

The correction excludes the known wrong SKU and unattributed legacy Microsoft
records **only for the affected game** from report minima, charts and deployment
indexes. Original archives remain intact. Explicit observations from another SKU
are retained. Compaction now preserves Microsoft URLs so future verified mappings
retain their provenance.

## Notification Audit

A read-only aggregate query found no retained `discord_outbox` rows for this
game/store and no Argentina/ARS rows in `wishlist_notification_state`. No personal
data was retrieved and no database rows were changed. This is not evidence that
no notification was ever sent: older outbox records may have been pruned.

The evaluator excludes the wrong price from all three wishlist conditions.
Discord's direct cache reader and queued-DM validation also reject it before send.
No notifications were sent, canceled or otherwise modified during this work.

## Regression Checks

`scripts/battlefront-identity.test.ts` covers all three IDs, same-name PC listings,
discovery/cache restoration, current prices, legacy and indexed histories, the
actual SEO data path, the winter catalog's winner, all three alert conditions,
the Discord cache reader and already queued DMs. Fixtures are isolated; no live
wishlist or vote writes are required.

Originally prepared without a deployment for review. The approved production
release must regenerate ISR/API caches and history indexes through the normal
deployment workflow; no in-place edits of production archives are required.
