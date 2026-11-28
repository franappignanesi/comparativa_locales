import assert from "node:assert/strict";
import test from "node:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { buildHistoryRuntime } from "./build-history-runtime";
import { readIndexedHistory, historyBucket } from "../src/lib/history-runtime";
import { readRuntimeFile } from "../src/lib/runtime-file-cache";
import type { PriceHistoryEntry } from "../src/lib/types";

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const point = (gameId: string, price: number, day = "01"): PriceHistoryEntry => ({ gameId, store: "steam", timestamp: `2026-09-${day}T12:00:00Z`, originalCurrency: "USD", originalFinalPrice: price, originalBasePrice: 50, arsFinalPrice: price * 1000, arsBasePrice: 50000, discountPct: 0, source: "snapshot" });

test("indexed history preserves every observation and source metadata but reads only matching games", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "barateam-history-"));
  try {
    const own = [point("first", 50), point("first", 25, "02"), point("second", 40)];
    const full = [{ ...point("first", 10), source: "itad" }, point("second", 20)];
    const metadata = { timestamp: "2026-11-28T12:00:00Z", enabled: true, source: "ITAD", matchedGames: 2, errors: [], checkedGames: { first: "2026-11-28T12:00:00Z" } };
    await fs.writeFile(path.join(root, "price-history.json.gz"), gzipSync(JSON.stringify({ timestamp: metadata.timestamp, entries: own })));
    await fs.writeFile(path.join(root, "itad-full-history.json"), JSON.stringify({ ...metadata, entries: full }));
    await fs.writeFile(path.join(root, "itad-history.json"), JSON.stringify({ ...metadata, entries: [{ ...point("first", 5), kind: "historical_low" }] }));
    const [built] = await buildHistoryRuntime(root);
    assert.deepEqual(built.counts, { own: 3, itad: 1, full: 2 });
    // Corrupt the original: request-time access must never depend on that giant archive.
    await fs.writeFile(path.join(root, "itad-full-history.json"), "not JSON");
    const selected = await readIndexedHistory("AR", new Set(["first"]), false, path.join(root, "history-runtime"));
    assert.deepEqual(selected!.entries.own, own.slice(0, 2));
    assert.deepEqual(selected!.entries.full, full.slice(0, 1));
    assert.deepEqual(selected!.manifest.parts.full.checkedGames, metadata.checkedGames);
    const summary = await readIndexedHistory("AR", new Set(["first"]), true, path.join(root, "history-runtime"));
    assert.equal(summary!.entries.own.length, 1);
    assert.equal(summary!.entries.own[0].originalFinalPrice, 25);
    assert.equal(summary!.manifest.ownStats.snapshots, 2);
    const missing = await readIndexedHistory("AR", new Set(["../../unknown"]), false, path.join(root, "history-runtime"));
    assert.deepEqual(missing!.entries, { own: [], itad: [], full: [] });
    assert.match(historyBucket("../../unknown"), /^[a-f0-9]{2}$/);

    const generated = path.join(root, "data", "generated");
    await fs.mkdir(generated, { recursive: true });
    await fs.cp(path.join(root, "history-runtime"), path.join(generated, "history-runtime"), { recursive: true });
    const historyModule = path.resolve("src/lib/history.ts");
    const code = `(async()=>{const {getPriceHistoryReport} = require(${JSON.stringify(historyModule)});
      const latest={timestamp:null,region:'AR',currency:'ARS',usdToTarget:1000,prices:[],errors:[]};
      const full=await getPriceHistoryReport(latest,{gameIds:new Set(['first']),includeFullItad:true});
      const summary=await getPriceHistoryReport(latest,{gameIds:new Set(['first']),summaryOnly:true});
      const all=await getPriceHistoryReport(latest); console.log(JSON.stringify({full,summary,all}));})().catch(e=>{console.error(e);process.exit(1)});`;
    const { stdout } = await exec(process.execPath, ["--require", require.resolve("tsx/cjs"), "-e", code], {
      cwd: root, env: { ...process.env, VERCEL: "1", POSTGRES_URL: "", DATABASE_URL: "" }
    });
    const reports = JSON.parse(stdout);
    assert.equal(reports.full.entriesByGame.first.length, 4);
    assert.equal(reports.full.lowsByGame.first.steam.arsFinalPrice, 5000);
    assert.deepEqual(reports.summary.entriesByGame, {});
    assert.equal(reports.summary.lowsByGame.first.steam.arsFinalPrice, 5000);
    assert.deepEqual(reports.all.entriesByGame, {});
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("immutable file reads share in-flight decompression and failed reads are retryable", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "barateam-file-cache-"));
  try {
    const file = path.join(root, "block.json.gz");
    await fs.writeFile(file, gzipSync(JSON.stringify({ value: [1, 2, 3] })));
    const reads = await Promise.all(Array.from({ length: 20 }, () => readRuntimeFile(file)));
    for (const value of reads) assert.equal(value, reads[0]);
    const missing = path.join(root, "new.json");
    await assert.rejects(readRuntimeFile(missing), { code: "ENOENT" });
    await fs.writeFile(missing, '{"ready":true}');
    assert.deepEqual(await readRuntimeFile(missing), { ready: true });
    assert.equal(await readIndexedHistory("AR", undefined, true, root), null);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
