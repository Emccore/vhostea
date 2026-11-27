// 认证：账号密码校验（PBKDF2-SHA256）+ HMAC 签名会话 Cookie + 防暴力破解
import { HttpError } from './http.js';
import { KV_LIMITS, KV_TTL, kvGetCached, kvPutCached } from './kv.js';

const encoder = new TextEncoder();
const COOKIE_NAME = 'vh_session';
const DEFAULT_TTL_HOURS = 12;
const AUTH_KV_KEY = 'config:auth';
const PBKDF2_ITERATIONS = 100000;
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/* ---------------- base64url ---------------- */

export function b64urlEncode(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const binary = atob(s + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function base64Utf8(text) {
  return b64urlEncode(encoder.encode(text)).replace(/-/g, '+').replace(/_/g, '/');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function safeEqualString(a, b) {
  const [ha, hb] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  return timingSafeEqual(ha, hb);
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
}

/* ---------------- 账号密码 ---------------- */

// KV 中只保存一条很小的密码记录；文件内容永远不会写入 KV
export async function loadAuthRecord(env) {
  if (!env || !env.KV) return null;
  const raw = await kvGetCached(env, AUTH_KV_KEY, KV_TTL.auth);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data.hash !== 'string') return null;
    return { hash: data.hash, pv: Number(data.pv) || 0 };
  } catch {
    return null;
  }
}

export async function isAuthConfigured(env) {
  if (env.AUTH_PASSWORD || env.AUTH_PASSWORD_HASH) return true;
  return !!(await loadAuthRecord(env));
}

async function verifyPassword(env, password, hash, plain) {
  if (hash) return verifyPbkdf2(String(password || ''), hash);
  return safeEqualString(String(password || ''), String(plain || ''));
}

// 只允许一个管理员账号，不存在访客或其它账号
export async function verifyCredentials(env, username, password) {
  const record = await loadAuthRecord(env);
  if (!record && !env.AUTH_PASSWORD && !env.AUTH_PASSWORD_HASH) {
    throw new HttpError(500, '尚未设置管理员密码：请在网页「修改密码」或配置 AUTH_PASSWORD', 'auth_not_configured');
  }
  const adminUser = env.AUTH_USER || 'admin';
  const adminOk = await safeEqualString(String(username || ''), adminUser);
  if (!adminOk) return null;

  const ok = record
    ? await verifyPbkdf2(String(password || ''), record.hash)
    : await verifyPassword(env, password, env.AUTH_PASSWORD_HASH, env.AUTH_PASSWORD);
  if (!ok) return null;
  return { username: adminUser, role: 'admin', pv: record ? record.pv : 0 };
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      key,
      256,
    ),
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${b64urlEncode(salt)}$${b64urlEncode(bits)}`;
}

// 网页端修改密码：写入 KV（1 次写入），并让所有旧会话在缓存过期后失效
export async function setAdminPassword(env, password) {
  const value = String(password || '');
  if (value.length < PASSWORD_MIN_LENGTH) {
    throw new HttpError(400, `新密码至少 ${PASSWORD_MIN_LENGTH} 位`, 'weak_password');
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    throw new HttpError(400, `新密码不能超过 ${PASSWORD_MAX_LENGTH} 位`, 'weak_password');
  }
  if (!env.KV) {
    throw new HttpError(409, '当前未绑定 KV，无法在网页修改密码；请设置 AUTH_PASSWORD 环境变量', 'no_kv');
  }

  const pv = Date.now();
  const hash = await hashPassword(value);
  await kvPutCached(
    env,
    AUTH_KV_KEY,
    JSON.stringify({ v: 1, pv, hash, updatedAt: new Date(pv).toISOString() }),
    { maxBytes: KV_LIMITS.authBytes, ttlMs: KV_TTL.auth },
  );
  return { pv };
}

async function verifyPbkdf2(password, stored) {
  const parts = String(stored).trim().split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    throw new HttpError(500, 'AUTH_PASSWORD_HASH 格式应为 pbkdf2_sha256$迭代次数$salt$hash', 'bad_hash');
  }
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10000) {
    throw new HttpError(500, 'AUTH_PASSWORD_HASH 的迭代次数不合法', 'bad_hash');
  }
  const salt = b64urlDecode(parts[2]);
  const expected = b64urlDecode(parts[3]);
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, expected.length * 8),
  );
  return timingSafeEqual(bits, expected);
}

/* ---------------- 会话 ---------------- */

export function sessionTtl(env) {
  const hours = Number(env.SESSION_TTL_HOURS);
  if (!Number.isFinite(hours) || hours <= 0) return DEFAULT_TTL_HOURS;
  return Math.min(Math.max(Math.round(hours), 1), 720);
}

export async function issueSessionCookie(env, username, requestUrl, pv = 0) {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new HttpError(500, '尚未配置 SESSION_SECRET（至少 16 个字符）', 'secret_not_configured');
  }
  const ttl = sessionTtl(env);
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    u: username,
    r: 'admin',
    pv,
    iat: now,
    exp: now + ttl * 3600,
    n: b64urlEncode(crypto.getRandomValues(new Uint8Array(8))),
  };
  const body = b64urlEncode(encoder.encode(JSON.stringify(payload)));
  const sig = b64urlEncode(await hmac(secret, body));
  const secure = new URL(requestUrl).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${body}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl * 3600}${secure}`;
}

export function clearSessionCookie(requestUrl) {
  const secure = requestUrl && String(requestUrl).startsWith('https:') ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export async function getSession(env, request) {
  const cookie = request.headers.get('cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return null;
  const token = match[1];
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const secret = env.SESSION_SECRET;
  if (!secret) return null;

  const expected = b64urlEncode(await hmac(secret, body));
  if (!timingSafeEqual(encoder.encode(expected), encoder.encode(sig))) return null;

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
  } catch {
    return null;
  }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
  // 旧版本可能签发过 guest 会话，升级后一律作废，避免被当成管理员
  if (payload.r !== 'admin') return null;

  // 密码版本：网页改密后旧会话立即失效（其它实例最多 60 秒内同步）
  const record = await loadAuthRecord(env);
  const expectedPv = record ? record.pv : 0;
  if (Number(payload.pv || 0) !== expectedPv) return null;

  return {
    username: String(payload.u || ''),
    role: 'admin',
    expiresAt: payload.exp,
  };
}

/* ---------------- 防暴力破解（单实例内存，尽力而为） ---------------- */

// 默认：15 分钟内连续失败 5 次 → 锁 5 分钟；继续失败则 10/20/40… 分钟，最长 24 小时
const DEFAULT_POLICY = {
  maxFails: 5,
  windowMs: 15 * 60 * 1000,
  baseLockMs: 5 * 60 * 1000,
  maxLockMs: 24 * 60 * 60 * 1000,
};

// 同一账号的分布式尝试：30 次失败 → 锁 5 分钟，逐级翻倍，最长 1 小时
export const USER_POLICY = {
  maxFails: 30,
  windowMs: 15 * 60 * 1000,
  baseLockMs: 5 * 60 * 1000,
  maxLockMs: 60 * 60 * 1000,
};

const attempts = new Map(); // key -> { fails, first, until, locks, windowMs }

function prune() {
  if (attempts.size < 5000) return;
  const now = Date.now();
  for (const [key, value] of attempts) {
    if (value.until < now && now - value.first > (value.windowMs || DEFAULT_POLICY.windowMs)) {
      attempts.delete(key);
    }
  }
  // 极端情况下仍过大时，按插入顺序淘汰最旧的记录，避免内存被刷爆
  while (attempts.size > 12000) {
    const oldest = attempts.keys().next().value;
    attempts.delete(oldest);
  }
}

export function checkLocked(key) {
  const item = attempts.get(key);
  if (!item) return 0;
  const now = Date.now();
  if (item.until > now) return Math.ceil((item.until - now) / 1000);
  if (now - item.first > (item.windowMs || DEFAULT_POLICY.windowMs)) {
    attempts.delete(key);
    return 0;
  }
  return 0;
}

export function noteFailure(key, policy = {}) {
  const rules = { ...DEFAULT_POLICY, ...policy };
  prune();
  const now = Date.now();
  let item = attempts.get(key);
  if (!item || now - item.first > rules.windowMs) {
    item = { fails: 0, first: now, until: 0, locks: 0, windowMs: rules.windowMs };
    attempts.set(key, item);
  }
  item.fails += 1;
  if (item.fails >= rules.maxFails) {
    item.locks += 1;
    const lock = Math.min(rules.baseLockMs * 2 ** (item.locks - 1), rules.maxLockMs);
    item.until = now + lock;
    item.fails = 0;
    item.first = now;
  }
}

export function noteSuccess(key) {
  attempts.delete(key);
}

// 失败后随机延迟 250–600ms，降低爆破速率，又不明显影响正常用户
export function failureDelay() {
  const ms = 250 + Math.floor(Math.random() * 350);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function clientIpFrom(request) {
  const trusted = request.headers.get('cf-connecting-ip');
  if (trusted) return trusted.trim().slice(0, 64);
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 64);
  return 'local';
}

export function lockMessage(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `尝试过于频繁，请 ${minutes} 分钟后再试`;
}
