import { promises as fs } from "fs";
import path from "path";
import { gzip } from "zlib";
import { promisify } from "util";
import { loadEnvConfig } from "@next/env";
import { dataPath, readJson, writeJson } from "../src/lib/cache";
import type { PriceHistoryEntry } from "../src/lib/types";
import { compressDeploymentCaches } from "../src/lib/deployment-cache";
import { buildHistoryRuntime } from "./build-history-runtime";

loadEnvConfig(process.cwd());

type PriceHistoryFile = {
  timestamp: string | null;
  entries: PriceHistoryEntry[];
};

const emptyHistory: PriceHistoryFile = { timestamp: null, entries: [] };
const gzipAsync = promisify(gzip);

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main(): Promise<void> {
  const generatedDir = dataPath("generated");
  const files = (await fs.readdir(generatedDir).catch(() => []))
    .filter((file) => /^(?:price-history|itad-full-history)(?:-[A-Z]{2})?\.json$/.test(file))
    .sort();
  const results = [];

  for (const file of files) {
    const filePath = path.join(generatedDir, file);
    const before = await fileSize(filePath);
    const history = await readJson<PriceHistoryFile>(filePath, emptyHistory);
    const compacted = {
      ...history,
      entries: history.entries.map(compactEntry)
    };
    await writeJson(filePath, compacted);
    const after = await fileSize(filePath);
    const gzipPath = `${filePath}.gz`;
    const gzipSize = await writeGzip(filePath, gzipPath);
    if ((process.env.PRICE_HISTORY_GZIP_ONLY === "1" && file.startsWith("price-history")) || process.argv.includes("--deploy-only")) {
      await fs.unlink(filePath).catch(() => undefined);
    }
    results.push({ file, entries: compacted.entries.length, before, after, gzip: gzipSize, saved: before - after });
  }

  const publicCaches = process.argv.includes("--deploy-only") ? await compressDeploymentCaches(generatedDir) : [];
  const historyIndex = process.argv.includes("--deploy-only") ? await buildHistoryRuntime(generatedDir) : [];
  console.log(JSON.stringify({ ok: true, files: results.length, results, publicCaches,
    publicCacheBytesSaved: publicCaches.reduce((total, file) => total + file.before - file.after, 0), historyIndex }, null, 2));
}

function compactEntry(entry: PriceHistoryEntry): PriceHistoryEntry {
  return {
    gameId: entry.gameId,
    store: entry.store,
    timestamp: entry.timestamp,
    originalCurrency: entry.originalCurrency ?? null,
    originalFinalPrice: entry.originalFinalPrice ?? null,
    originalBasePrice: entry.originalBasePrice ?? null,
    arsFinalPrice: entry.arsFinalPrice ?? null,
    arsBasePrice: entry.arsBasePrice ?? null,
    discountPct: entry.discountPct ?? null,
    source: entry.source,
    ...(entry.store === "microsoft" && entry.url ? { url: entry.url } : {}),
    ...(entry.kind ? { kind: entry.kind } : {})
  };
}

async function fileSize(filePath: string): Promise<number> {
  return (await fs.stat(filePath)).size;
}

async function writeGzip(filePath: string, gzipPath: string): Promise<number> {
  const content = await fs.readFile(filePath);
  const compressed = await gzipAsync(content, { level: 9 });
  await fs.writeFile(gzipPath, compressed);
  return compressed.length;
}
