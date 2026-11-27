// KV 用量守卫：只把「配置」写进 KV，绝不存文件内容。
// Cloudflare KV 免费额度：10 万次读取/天、1000 次写入/天、1GB 存储。
// 本项目按 80% 作为硬上限，并通过进程内缓存把读取量压到额度的千分之一量级。
import { HttpError } from './http.js';

export const KV_FREE = Object.freeze({
  readsPerDay: 100000,
  writesPerDay: 1000,
  storageBytes: 1024 ** 3,
});

// 不使用超过免费额度的 80%
export const KV_BUDGET_RATIO = 0.8;

export const KV_LIMITS = Object.freeze({
  readsPerDay: Math.floor(KV_FREE.readsPerDay * KV_BUDGET_RATIO), // 80000
  writesPerDay: Math.floor(KV_FREE.writesPerDay * KV_BUDGET_RATIO), // 800
  storageBytes: Math.floor(KV_FREE.storageBytes * KV_BUDGET_RATIO), // 819MB
  // 单个配置值的硬上限：两者相加 < 264KB，约占 80% 存储额度的 0.03%
  configBytes: 256 * 1024,
  authBytes: 8 * 1024,
});

// 配置缓存：1 分钟内同一实例最多读 1 次，读取量约 2880 次/天/实例
export const KV_TTL = Object.freeze({
  sources: 60 * 1000,
  auth: 60 * 1000,
});

const cache = new Map(); // key -> { value, expires }
let usage = { day: dayKey(), reads: 0, writes: 0 };

function dayKey() {
  return new Date().toISOString().slice(0, 10);
}

function resetIfNewDay() {
  const today = dayKey();
  if (usage.day !== today) usage = { day: today, reads: 0, writes: 0 };
}

export function kvUsage() {
  resetIfNewDay();
  return {
    ...usage,
    readsLimit: KV_LIMITS.readsPerDay,
    writesLimit: KV_LIMITS.writesPerDay,
    budgetRatio: KV_BUDGET_RATIO,
    configBytesLimit: KV_LIMITS.configBytes,
  };
}

export async function kvGetCached(env, key, ttlMs) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value;
  if (!env || !env.KV) return null;

  resetIfNewDay();
  let value;
  try {
    value = await env.KV.get(key);
    usage.reads += 1;
  } catch (err) {
    console.error('KV 读取失败', key, err);
    throw new HttpError(503, '读取配置存储失败，请稍后重试', 'kv_read_failed');
  }
  cache.set(key, { value, expires: now + ttlMs });
  return value;
}

export async function kvPutCached(env, key, value, { maxBytes, ttlMs }) {
  if (!env || !env.KV) throw new HttpError(409, '当前未绑定 KV 存储', 'no_kv');

  const text = String(value);
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > maxBytes) {
    throw new HttpError(413, `配置体积 ${bytes} B 超过单键上限 ${maxBytes} B，已拒绝写入`, 'kv_too_large');
  }

  resetIfNewDay();
  if (usage.writes >= KV_LIMITS.writesPerDay) {
    throw new HttpError(
      429,
      `已达到 KV 每日写入保护阈值（免费额度的 ${Math.round(KV_BUDGET_RATIO * 100)}%），请稍后再试`,
      'kv_budget',
    );
  }

  await env.KV.put(key, text);
  usage.writes += 1;
  cache.set(key, { value: text, expires: Date.now() + ttlMs });
}

export function invalidateKvCache(key) {
  cache.delete(key);
}
