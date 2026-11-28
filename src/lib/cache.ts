import { promises as fs } from "fs";
import path from "path";
import { gunzip } from "zlib";
import { promisify } from "util";
import { hasOperationalStore, readJsonState, stateKeyFromPath, writeJsonState } from "./operational-store";
import { invalidateRuntimeFile, readRuntimeFile } from "./runtime-file-cache";

const root = process.cwd();
const gunzipAsync = promisify(gunzip);

export function dataPath(...parts: string[]): string {
  return path.join(root, "data", ...parts);
}

export async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  if (isStaticPublicCache(filePath)) {
    if (process.env.VERCEL && !/price-history|itad-full-history/.test(filePath)) {
      for (const file of [filePath, `${filePath}.gz`]) {
        try { return await readRuntimeFile<T>(file); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
    }
    const local = await readLocalJson<T>(filePath, null);
    if (local) return local;
  }

  try {
    const operational = await readJsonState<T>(stateKeyFromPath(filePath));
    if (operational) return operational;
  } catch (error) {
    console.error("[cache] operational read failed; falling back to local JSON", {
      key: stateKeyFromPath(filePath),
      error: error instanceof Error ? error.message : String(error)
    });
  }
  return (await readLocalJson<T>(filePath, fallback)) ?? fallback;
}

export async function writeJson(filePath: string, data: unknown): Promise<void> {
  invalidateRuntimeFile(filePath);
  invalidateRuntimeFile(`${filePath}.gz`);
  if (isStaticPublicCache(filePath)) {
    await writeLocalJson(filePath, data);
    if (!shouldMirrorPublicCacheToOperational()) return;
  }

  if (hasOperationalStore()) {
    await writeJsonState(stateKeyFromPath(filePath), data);
    if (process.env.NODE_ENV === "production") return;
  }
  await writeLocalJson(filePath, data);
}

async function readLocalJson<T>(filePath: string, fallback: T | null): Promise<T | null> {
  if (/price-history(?:-[A-Z]{2})?\.json$/.test(filePath)) {
    const candidates: Array<{ value: T; time: number }> = [];
    for (const compressed of [false, true]) {
      try {
        const bytes = await fs.readFile(compressed ? `${filePath}.gz` : filePath);
        const content = compressed ? await gunzipAsync(bytes) : bytes;
        const value = JSON.parse(content.toString("utf8")) as T;
        const time = Date.parse((value as { timestamp?: string }).timestamp ?? "");
        candidates.push({ value, time: Number.isFinite(time) ? time : -Infinity });
      } catch { /* Missing or invalid variants must not hide the other copy. */ }
    }
    return candidates.sort((a, b) => b.time - a.time)[0]?.value ?? fallback;
  }
  try {
    const content = await fs.readFile(filePath, "utf8");
    return JSON.parse(content) as T;
  } catch {
    try {
      const compressed = await fs.readFile(`${filePath}.gz`);
      const content = await gunzipAsync(compressed);
      return JSON.parse(content.toString("utf8")) as T;
    } catch {
      return fallback;
    }
  }
}

async function writeLocalJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await fs.rename(temporaryPath, filePath);
}

function isStaticPublicCache(filePath: string): boolean {
  if (process.env.GLITCHPRICE_PUBLIC_CACHE_SOURCE === "operational") return false;
  const key = stateKeyFromPath(filePath);
  return (
    key === "generated/game-sample.json" ||
    key === "generated/microsoft-discovery.json" ||
    /^generated\/latest-prices(?:-[A-Z]{2})?\.json$/.test(key) ||
    /^generated\/price-history(?:-[A-Z]{2})?\.json$/.test(key) ||
    /^generated\/itad(?:-full)?-history(?:-[A-Z]{2})?\.json$/.test(key)
  );
}

function shouldMirrorPublicCacheToOperational(): boolean {
  return process.env.GLITCHPRICE_MIRROR_PUBLIC_CACHE_TO_OPERATIONAL === "1" && process.env.GLITCHPRICE_ALLOW_PUBLIC_CACHE_OPERATIONAL_WRITES === "1";
}

export async function readLatestValid<T extends { timestamp: string | null }>(
  filePath: string,
  fallback: T
): Promise<T> {
  const data = await readJson<T>(filePath, fallback);
  return data.timestamp ? data : fallback;
}
