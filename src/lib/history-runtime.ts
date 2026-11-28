import { createHash } from "node:crypto";
import path from "node:path";
import { dataPath } from "./cache";
import { readRuntimeFile } from "./runtime-file-cache";
import type { RegionId } from "./regions";
import type { PriceHistoryEntry } from "./types";

export type HistoryArchive = { timestamp: string | null; entries: PriceHistoryEntry[]; enabled?: boolean; source?: string; matchedGames?: number; errors?: string[]; checkedGames?: Record<string, string> };
export const HISTORY_PARTS = ["own", "itad", "full"] as const;
export type HistoryPart = typeof HISTORY_PARTS[number];
export type HistoryBlock = Record<HistoryPart, PriceHistoryEntry[]>;
export type HistoryManifest = { version: 1; parts: Record<HistoryPart, Omit<HistoryArchive, "entries">>; buckets: string[]; ownStats: { startedAt: string | null; snapshots: number }; counts: Record<HistoryPart, number> };
export const emptyHistoryBlock = (): HistoryBlock => ({ own: [], itad: [], full: [] });
export const historyBucket = (gameId: string) => createHash("sha256").update(gameId).digest("hex").slice(0, 2);

export async function readIndexedHistory(region: RegionId, gameIds?: Set<string>, summaryOnly = false, directory = dataPath("generated", "history-runtime")) {
  const root = path.join(directory, region);
  let manifest: HistoryManifest;
  try { manifest = await readRuntimeFile<HistoryManifest>(path.join(root, "manifest.json")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  if (manifest.version !== 1) throw new Error("Unsupported history index version");
  const entries = emptyHistoryBlock();
  const files = summaryOnly ? ["summary.json.gz"] : [...new Set(gameIds ? [...gameIds].map(historyBucket) : manifest.buckets)]
    .filter(bucket => manifest.buckets.includes(bucket)).map(bucket => `${bucket}.json.gz`);
  // Read blocks sequentially; concurrent requests share a bounded file cache.
  for (const file of files) {
    const block = await readRuntimeFile<HistoryBlock>(path.join(root, file));
    for (const part of HISTORY_PARTS) for (const entry of block[part]) if (!gameIds || gameIds.has(entry.gameId)) entries[part].push(entry);
  }
  return { manifest, entries };
}
