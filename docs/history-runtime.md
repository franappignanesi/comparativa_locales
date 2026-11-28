# Price history in production

The scheduled workers remain the owners of the full price and history JSON archives. A browser request must not refresh stores, backfill ITAD, or deserialize a country's full archive.

## Deployment

`compact-price-history.ts --deploy-only` generates `data/generated/history-runtime/<region>/` before Next.js builds:

- 256 deterministic hash buckets at most, each containing the original observations for its games, separated into own snapshots, ITAD lows, and full ITAD history.
- A summary containing minimum-price candidates per game, store, original currency, source, and observation kind. No chart series is reconstructed from these minima.
- A versioned manifest with archive metadata, counts, checked-game timestamps, and global snapshot statistics. It is written after all blocks are complete.

The source archives and the workers' durable backups are not truncated. Next.js function traces include the runtime index and exclude the monolithic history files. Every Git, CLI, daily refresh, and curator publication uses the same build preparation.

## Requests

The library reads only the summary; `/api/history` requires one `gameId` and reads only its hash bucket. The returned chart keeps every matching observation and uses the existing currency conversion and historical-low rules. Summary statistics describe the archive globally; chart statistics describe the selected observations.

Immutable file reads share in-flight work. Decompression is limited to two concurrent reads per process, and retained parsed data has a 96 MiB estimated budget (three times the decoded JSON length). Rejected reads do not poison the cache. This budget is not a limit on total process memory.

On Vercel, a missing index fails closed rather than falling back to an unbounded archive read. Missing current prices do not start a catalog-wide scrape. ITAD history imports continue in scheduled workers; request-time history reads are cache-only. Exchange-rate requests have a five-second timeout. Public history responses are CDN-cacheable for five minutes, and catalog/history functions have a 30-second execution limit.

## Checks

`npx tsx --test scripts/history-runtime.test.ts scripts/history.test.ts scripts/deployment-cache.test.ts`

These cover archive preservation, per-game reads, summary minima, immutable read deduplication, retryable failures, and existing chart/currency invariants. A deployment must also be checked against the latest public dataset, not just the older checked-in fixtures.
