import { promises as fs } from "node:fs";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";

const unzip = promisify(gunzip);
const budget = 96 * 1024 * 1024;
const cached = new Map<string, { value: unknown; bytes: number }>();
const pending = new Map<string, Promise<unknown>>();
let used = 0;
let active = 0;
const waiting: Array<() => void> = [];

// Immutable deployment files only. Share cold reads and bound retained data and decompression concurrency.
export async function readRuntimeFile<T>(file: string): Promise<T> {
  const hit = cached.get(file);
  if (hit) { cached.delete(file); cached.set(file, hit); return hit.value as T; }
  const existing = pending.get(file);
  if (existing) return existing as Promise<T>;
  const loading = load(file);
  pending.set(file, loading);
  try { return await loading as T; }
  finally { pending.delete(file); }
}

async function load(file: string): Promise<unknown> {
  if (active >= 2) await new Promise<void>(resolve => waiting.push(resolve));
  else active++;
  try {
    const bytes = await fs.readFile(file);
    const decoded = file.endsWith(".gz") ? await unzip(bytes) : bytes;
    const value: unknown = JSON.parse(decoded.toString("utf8"));
    const weight = decoded.length * 3;
    if (weight <= budget) {
      while (used + weight > budget && cached.size) invalidateRuntimeFile(cached.keys().next().value!);
      cached.set(file, { value, bytes: weight }); used += weight;
    }
    return value;
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

export function invalidateRuntimeFile(file: string) {
  const old = cached.get(file);
  if (old) { used -= old.bytes; cached.delete(file); }
}
