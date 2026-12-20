import { promises as fs } from "node:fs";
import path from "node:path";
import { gzip, gunzip } from "node:zlib";
import { promisify } from "node:util";
import { REGIONS } from "../src/lib/regions";
import { emptyHistoryBlock, HISTORY_PARTS, historyBucket, type HistoryArchive, type HistoryBlock, type HistoryManifest } from "../src/lib/history-runtime";
import type { PriceHistoryEntry } from "../src/lib/types";
import { correctStoreHistoryEntries } from "../src/lib/store-identity-corrections";

const zip = promisify(gzip);
const unzip = promisify(gunzip);
const prefixes = { own: "price-history", itad: "itad-history", full: "itad-full-history" };

export async function buildHistoryRuntime(directory: string) {
  const results = [];
  for (const region of REGIONS) {
    const root = path.join(directory, "history-runtime", region.id);
    const blocks = new Map<string, HistoryBlock>();
    const summary = emptyHistoryBlock();
    const manifest: HistoryManifest = { version: 1, parts: { own: { timestamp: null }, itad: { timestamp: null }, full: { timestamp: null } }, buckets: [], ownStats: { startedAt: null, snapshots: 0 }, counts: { own: 0, itad: 0, full: 0 } };
    let found = false;
    const snapshots = new Set<string>();
    for (const part of HISTORY_PARTS) {
      const name = `${prefixes[part]}${region.id === "AR" ? "" : `-${region.id}`}.json`;
      const archive = await readArchive(path.join(directory, name));
      if (!archive) continue;
      found = true;
      const { entries: archivedEntries, ...metadata } = archive;
      const entries = correctStoreHistoryEntries(archivedEntries);
      manifest.parts[part] = metadata;
      manifest.counts[part] = entries.length;
      const minima = new Map<string, PriceHistoryEntry>();
      for (const entry of entries) {
        const bucket = historyBucket(entry.gameId);
        let block = blocks.get(bucket);
        if (!block) { block = emptyHistoryBlock(); blocks.set(bucket, block); }
        block[part].push(entry);
        const key = JSON.stringify([entry.gameId, entry.store, entry.originalCurrency, entry.source, entry.kind]);
        const value = lowValue(entry);
        const previous = minima.get(key);
        if (value != null && (!previous || value < lowValue(previous)!)) minima.set(key, entry);
        if (part === "own") {
          snapshots.add(entry.timestamp);
          if (!manifest.ownStats.startedAt || entry.timestamp < manifest.ownStats.startedAt) manifest.ownStats.startedAt = entry.timestamp;
        }
      }
      summary[part] = [...minima.values()];
    }
    if (!found) continue;
    await fs.mkdir(root, { recursive: true });
    for (const [bucket, block] of blocks) await fs.writeFile(path.join(root, `${bucket}.json.gz`), await zip(JSON.stringify(block), { level: 6 }));
    await fs.writeFile(path.join(root, "summary.json.gz"), await zip(JSON.stringify(summary), { level: 6 }));
    manifest.buckets = [...blocks.keys()].sort();
    manifest.ownStats.snapshots = snapshots.size;
    // Publish the manifest last; an incomplete index must never masquerade as a complete archive.
    await fs.writeFile(path.join(root, "manifest.json"), JSON.stringify(manifest));
    results.push({ region: region.id, blocks: blocks.size, counts: manifest.counts });
  }
  return results;
}

async function readArchive(file: string): Promise<HistoryArchive | null> {
  try { return JSON.parse(await fs.readFile(file, "utf8")) as HistoryArchive; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  try { return JSON.parse((await unzip(await fs.readFile(`${file}.gz`))).toString("utf8")) as HistoryArchive; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

function lowValue(entry: PriceHistoryEntry): number | null {
  const value = entry.originalCurrency?.toUpperCase() === "USD" && (entry.originalFinalPrice ?? 0) > 0 ? entry.originalFinalPrice : entry.arsFinalPrice;
  return value != null && Number.isFinite(value) ? value : null;
}
