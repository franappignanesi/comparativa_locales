# Seasonal Steam offers

The autumn and winter routes share the catalog, historical-low ranking, curated
selection, community carousel (top 10) and five-vote budget.

## Activate a campaign

Edit `data/seasonal-offers.json`:

- `activeSeason`: `"winter"`, `"autumn"`, or `null` to hide both campaigns.
- `campaignYear`: the year in which the sale starts. Keep December's year through
  the following January so votes do not reset halfway through the sale.
- `winterVideoId`: a YouTube video ID, or `null` to omit the video card.

Selections live in `data/winter-selection.json` and `data/autumn-selection.json`.
Use exact Steam application/package/bundle IDs, not title matching. New games
must also exist in the catalog; adding only a selection entry does not scrape it.

Deploy after changing configuration or selections. There is no automatic calendar
activation: future sale dates must be verified before enabling the campaign.

## Votes and appearance

Vote campaigns use `steam-{season}-{campaignYear}`. Old votes are preserved and
isolated from other seasons and years. Postgres still enforces five unique slots
per user and campaign. No database migration or clearing of autumn votes is needed.

Winter uses snowflakes in navigation and ambient animation, tree icons for voting,
and icy cyan accents. Foreground/background snow does not intercept input, pauses
in hidden tabs, and is disabled with reduced-motion preferences.

The inactive route redirects to the library and is excluded from the sitemap.
The autumn video is never shown in winter unless explicitly configured with its ID.
