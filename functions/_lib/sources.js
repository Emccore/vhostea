// 文件源：配置解析 + 五种适配器（autoindex / nginx-json / webdav / json 清单 / R2 存储桶）
import { HttpError } from './http.js';
import { KV_LIMITS, KV_TTL, kvGetCached, kvPutCached } from './kv.js';

const KV_KEY = 'config:sources';
const MAX_SOURCES = 24;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export const SOURCE_TYPES = [
  { id: 'autoindex', label: 'HTML 目录索引（nginx / Apache / Caddy）' },
  { id: 'nginx-json', label: 'nginx JSON 索引（autoindex_format json）' },
  { id: 'webdav', label: 'WebDAV（Nextcloud / Alist / nginx-dav）' },
  { id: 'json', label: '自定义 JSON 清单接口' },
  { id: 'r2', label: 'Cloudflare R2 存储桶' },
];

/* ---------------- 路径 ---------------- */

export function normalizePath(raw) {
  let p = String(raw == null ? '/' : raw);
  try {
    p = decodeURIComponent(p);
  } catch {
    /* 保留原样，交给后续校验 */
  }
  p = p.replace(/\\/g, '/');
  if (!p.startsWith('/')) p = '/' + p;
  const parts = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') throw new HttpError(400, '非法路径');
    if (/[\u0000-\u001f\u007f]/.test(seg)) throw new HttpError(400, '非法路径');
    parts.push(seg);
  }
  return '/' + parts.join('/');
}

export function joinPath(dir, name) {
  return dir === '/' ? '/' + name : dir + '/' + name;
}

export function parentPath(path) {
  if (!path || path === '/') return null;
  const idx = path.lastIndexOf('/');
  return idx <= 0 ? '/' : path.slice(0, idx);
}

function encodeSegments(path) {
  return path
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
}

function buildUrl(source, path, { dir = false } = {}) {
  let base;
  try {
    base = new URL(source.baseUrl);
  } catch {
    throw new HttpError(400, `文件源「${source.name}」的地址无效`);
  }
  const prefix = base.pathname.replace(/\/+$/, '');
  const suffix = path === '/' ? '' : '/' + encodeSegments(path);
  let url = `${base.origin}${prefix}${suffix}`;
  if (dir && !url.endsWith('/')) url += '/';
  if (base.search) url += base.search;
  return url;
}

function entryFor(dir, name, isDir, size, mtime) {
  const bytes = size == null || size === '' ? NaN : Number(size);
  return {
    name,
    path: joinPath(dir, name),
    dir: !!isDir,
    size: Number.isFinite(bytes) && bytes >= 0 ? bytes : null,
    mtime: Number.isFinite(mtime) ? mtime : null,
  };
}

/* ---------------- 配置读写 ---------------- */

export function normalizeSource(raw, index = 0) {
  if (!raw || typeof raw !== 'object') throw new HttpError(400, `第 ${index + 1} 个文件源格式不正确`);

  const name = String(raw.name || '').trim();
  if (!name) throw new HttpError(400, `第 ${index + 1} 个文件源缺少名称`);

  let id = String(raw.id || '').trim().toLowerCase();
  if (!id) id = `src${index + 1}`;
  if (!ID_RE.test(id)) throw new HttpError(400, `标识「${id}」只能使用小写字母、数字、- 和 _`);

  const type = String(raw.type || 'autoindex');
  if (!SOURCE_TYPES.some((t) => t.id === type)) throw new HttpError(400, `文件源「${name}」的类型不受支持`);

  // 所有文件统一由后端代理，不保存任何直连地址配置
  const out = {
    id,
    name: name.slice(0, 60),
    type,
    note: String(raw.note || '').slice(0, 120),
  };

  if (raw.writable === false) out.writable = false;

  if (type === 'r2') {
    const binding = String(raw.binding || 'BUCKET').trim() || 'BUCKET';
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(binding)) {
      throw new HttpError(400, `文件源「${name}」的 R2 绑定名称不合法（例如 BUCKET）`);
    }
    let prefix = String(raw.prefix || '').trim().replace(/^\/+/, '');
    if (prefix && !prefix.endsWith('/')) prefix += '/';
    out.binding = binding;
    if (prefix) out.prefix = prefix;
  } else {
    const baseUrl = String(raw.baseUrl || '').trim();
    let parsed;
    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new HttpError(400, `文件源「${name}」的地址不是合法 URL`);
    }
    if (!/^https?:$/.test(parsed.protocol)) throw new HttpError(400, `文件源「${name}」只支持 http / https 地址`);
    out.baseUrl = baseUrl;
  }

  if (raw.auth && (raw.auth.username || raw.auth.password)) {
    out.auth = {
      username: String(raw.auth.username || '').slice(0, 120),
      password: String(raw.auth.password || '').slice(0, 200),
    };
  }

  if (raw.headers && typeof raw.headers === 'object' && !Array.isArray(raw.headers)) {
    const headers = {};
    for (const [key, value] of Object.entries(raw.headers)) {
      if (!key || typeof value !== 'string') continue;
      if (!/^[A-Za-z0-9-]{1,64}$/.test(key)) throw new HttpError(400, `自定义请求头「${key}」不合法`);
      if (/^(host|content-length|connection)$/i.test(key)) continue;
      headers[key] = value.slice(0, 600);
    }
    if (Object.keys(headers).length) out.headers = headers;
  }

  return out;
}

export function normalizeSources(rawList) {
  if (!Array.isArray(rawList)) throw new HttpError(400, '文件源配置必须是数组');
  if (rawList.length > MAX_SOURCES) throw new HttpError(400, `最多支持 ${MAX_SOURCES} 个文件源`);
  const list = rawList.map((item, index) => normalizeSource(item, index));
  const seen = new Set();
  for (const item of list) {
    if (seen.has(item.id)) throw new HttpError(400, `文件源标识「${item.id}」重复`);
    seen.add(item.id);
  }
  return list;
}

export async function loadSources(env) {
  let rawList = null;

  if (env.KV) {
    try {
      const stored = await kvGetCached(env, KV_KEY, KV_TTL.sources);
      if (stored) rawList = JSON.parse(stored);
    } catch (err) {
      console.error('读取 KV 文件源配置失败', err);
    }
  }

  if (!Array.isArray(rawList)) {
    if (!env.FILE_SOURCES) return [];
    try {
      rawList = JSON.parse(env.FILE_SOURCES);
    } catch {
      throw new HttpError(500, '环境变量 FILE_SOURCES 不是合法的 JSON');
    }
  }

  if (!Array.isArray(rawList)) throw new HttpError(500, '文件源配置必须是数组');

  const list = [];
  for (let i = 0; i < Math.min(rawList.length, MAX_SOURCES); i++) {
    try {
      list.push(normalizeSource(rawList[i], i));
    } catch (err) {
      console.error('忽略无效文件源：', err.message);
    }
  }
  return list;
}

export async function saveSources(env, list) {
  if (!env.KV) throw new HttpError(409, '当前未绑定 KV 存储，网页端无法保存；请改用 FILE_SOURCES 环境变量', 'no_kv');
  const normalized = normalizeSources(list);
  await kvPutCached(env, KV_KEY, JSON.stringify(normalized), {
    maxBytes: KV_LIMITS.configBytes,
    ttlMs: KV_TTL.sources,
  });
  return normalized;
}

export async function findSource(env, id) {
  const list = await loadSources(env);
  return list.find((item) => item.id === id) || null;
}

// 只返回展示所需的信息，绝不暴露源站地址、端口或凭据
export function publicSource(source) {
  return {
    id: source.id,
    name: source.name,
    type: source.type,
    note: source.note || '',
    protected: !!(source.auth || source.headers),
    writable: isWritable(source),
    canMkdir: canMkdir(source),
  };
}

export function isWritable(source) {
  if (!source || source.writable === false) return false;
  return source.type === 'r2' || source.type === 'webdav';
}

export function canMkdir(source) {
  return isWritable(source) && source.type === 'webdav';
}

/* ---------------- R2 键与绑定 ---------------- */

export function r2Prefix(source) {
  let prefix = String(source.prefix || '').replace(/^\/+/, '');
  if (prefix && !prefix.endsWith('/')) prefix += '/';
  return prefix;
}

export function r2Key(source, path) {
  return r2Prefix(source) + (path === '/' ? '' : String(path).replace(/^\/+/, ''));
}

function r2DirPrefix(source, path) {
  const rel = path === '/' ? '' : String(path).replace(/^\/+/, '') + '/';
  return r2Prefix(source) + rel;
}

export function getBucket(env, source) {
  const binding = source.binding || 'BUCKET';
  const bucket = env && env[binding];
  if (!bucket || typeof bucket.list !== 'function') {
    throw new HttpError(500, `未绑定 R2 存储桶「${binding}」，请在 Pages 项目中添加 R2 绑定`);
  }
  return bucket;
}

/* ---------------- 上游请求 ---------------- */

export function applyUpstreamAuth(source, headers) {
  if (source.auth && source.auth.username != null) {
    const raw = `${source.auth.username}:${source.auth.password || ''}`;
    headers.set('authorization', 'Basic ' + encodeBase64Utf8(raw));
  }
  if (source.headers) {
    for (const [key, value] of Object.entries(source.headers)) headers.set(key, value);
  }
  return headers;
}

function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function upstreamFetch(source, url, init = {}) {
  const headers = applyUpstreamAuth(source, new Headers(init.headers || {}));
  const timeout = init.timeout || 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const { timeout: _drop, ...rest } = init;
  try {
    return await fetch(url, { ...rest, headers, signal: controller.signal, redirect: 'follow' });
  } catch (err) {
    const reason = err && err.name === 'AbortError' ? '请求超时' : (err && err.message) || '网络错误';
    throw new HttpError(502, `无法连接文件源：${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 列表分发 ---------------- */

export async function listDirectory(env, source, path) {
  switch (source.type) {
    case 'r2':
      return listR2(env, source, path);
    case 'nginx-json':
      return listNginxJson(source, path);
    case 'webdav':
      return listWebdav(source, path);
    case 'json':
      return listManifest(source, path);
    default:
      return listAutoindex(source, path);
  }
}

/* ---------------- Cloudflare R2 ---------------- */

async function listR2(env, source, path) {
  const bucket = getBucket(env, source);
  const prefix = r2DirPrefix(source, path);
  const entries = [];
  const seen = new Set();
  let cursor;

  for (let page = 0; page < 5; page++) {
    const result = await bucket.list({ prefix, delimiter: '/', cursor, limit: 1000 });
    for (const item of result.delimitedPrefixes || []) {
      const name = item.slice(prefix.length).replace(/\/$/, '');
      if (!name || name.includes('/') || seen.has(name)) continue;
      seen.add(name);
      entries.push(entryFor(path, name, true, null, null));
    }
    for (const object of result.objects || []) {
      if (object.key === prefix || object.key.endsWith('/')) continue;
      const name = object.key.slice(prefix.length);
      if (!name || name.includes('/') || seen.has(name)) continue;
      seen.add(name);
      const uploaded = object.uploaded ? new Date(object.uploaded).getTime() : null;
      entries.push(entryFor(path, name, false, object.size, uploaded));
    }
    if (!result.truncated) break;
    cursor = result.cursor;
  }

  return entries;
}

export async function resolveFileUrl(source, path) {
  if (source.type === 'json') {
    const idx = path.lastIndexOf('/');
    const parent = idx <= 0 ? '/' : path.slice(0, idx);
    const name = path.slice(idx + 1);
    try {
      const entries = await listManifest(source, parent);
      const hit = entries.find((item) => item.name === name && item.rawUrl);
      if (hit) return hit.rawUrl;
    } catch {
      /* 回退到拼接地址 */
    }
  }
  return buildUrl(source, path);
}

/* ---------------- autoindex（HTML） ---------------- */

async function listAutoindex(source, path) {
  const url = buildUrl(source, path, { dir: true });
  const res = await upstreamFetch(source, url, { headers: { accept: 'text/html,application/xhtml+xml' } });
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, `文件源拒绝访问（${res.status}），请检查 Basic 认证或自定义请求头`);
  }
  if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `文件源返回 ${res.status}`);
  const html = await readHtmlText(res);
  return parseAutoindex(html, path, url);
}

function charsetOf(text) {
  const match = /charset\s*=\s*["']?([\w.:-]+)/i.exec(String(text || ''));
  return match ? match[1].toLowerCase() : '';
}

// 兼容 GBK / Big5 / Shift_JIS 等非 UTF-8 目录页：先看响应头，再看 <meta charset>
async function readHtmlText(res) {
  const buffer = await res.arrayBuffer();
  let charset = charsetOf(res.headers.get('content-type'));
  if (!charset) charset = charsetOf(new TextDecoder('utf-8').decode(buffer.slice(0, 2048)));
  if (charset && !/^utf-?8$/i.test(charset)) {
    try {
      return new TextDecoder(charset).decode(buffer);
    } catch {
      /* 运行时不支持该编码时回退 UTF-8 */
    }
  }
  return new TextDecoder('utf-8').decode(buffer);
}

function decodeEntities(text) {
  return String(text)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

const ANCHOR_RE = /<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([^<]*)(?:<\/a>)?/gi;

// 百分号编码统一为大写，避免源站的小写 %e4 与本地生成的 %E4 前缀比较失败
function normalizeEncoding(path) {
  return String(path).replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
}

// 目录页结构差异很大：表格、<ul>/<li>、<pre> 文本、纯 <div> 都可能
// 这里按几种切分方式各解析一遍，取条目最多的一种
function parseAutoindex(html, dirPath, dirUrl) {
  const dirPrefix = normalizeEncoding(new URL(dirUrl).pathname); // 已编码，且以 / 结尾
  const strategies = [];
  if (/<tr[\s>]/i.test(html)) strategies.push(html.split(/<tr[\s>]/i).slice(1));
  if (/<li[\s>]/i.test(html)) strategies.push(html.split(/<li[\s>]/i).slice(1));
  strategies.push(html.split(/(?=<a\b)/i).slice(1));

  let best = [];
  for (const chunks of strategies) {
    const entries = collectAutoindexEntries(chunks, dirPath, dirUrl, dirPrefix);
    if (entries.length > best.length) best = entries;
  }
  return best;
}

function collectAutoindexEntries(chunks, dirPath, dirUrl, dirPrefix) {
  const entries = [];
  const seen = new Set();

  for (const chunk of chunks) {
    let hit = null;
    let label = '';
    for (const anchor of chunk.matchAll(ANCHOR_RE)) {
      const href = decodeEntities((anchor[1] ?? anchor[2] ?? anchor[3] ?? '').trim());
      hit = resolveChild(href, dirUrl, dirPrefix);
      if (hit) {
        label = stripTags(anchor[4] || '');
        break;
      }
    }
    if (!hit || seen.has(hit.name)) continue;
    seen.add(hit.name);

    // 去掉链接文字再解析大小/时间，避免文件名里的数字被误当成体积
    let text = stripTags(chunk);
    if (label) text = text.replace(label, ' ');
    const size = hit.dir ? null : parseSize(text);
    const mtime = parseDateLoose(matchDateToken(text));
    entries.push(entryFor(dirPath, hit.name, hit.dir, size, mtime));
  }

  return entries;
}

function resolveChild(href, dirUrl, dirPrefix) {
  if (!href || href.startsWith('#') || /^javascript:/i.test(href)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^https?:/i.test(href)) return null;
  let resolved;
  try {
    resolved = new URL(href, dirUrl);
  } catch {
    return null;
  }
  const pathname = normalizeEncoding(resolved.pathname);
  if (!pathname.startsWith(dirPrefix) || pathname === dirPrefix) return null;

  const rest = pathname.slice(dirPrefix.length);
  const isDir = rest.endsWith('/');
  let name;
  try {
    name = decodeURIComponent(isDir ? rest.slice(0, -1) : rest);
  } catch {
    return null;
  }
  if (!name || name === '.' || name === '..' || name.includes('/')) return null;
  return { name, dir: isDir };
}

function parseSize(text) {
  const match = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*([KMGTP])i?B?(?=\s|$)/i.exec(text);
  if (match) {
    const value = Number(match[1].replace(',', '.'));
    const unit = 'KMGTP'.indexOf(match[2].toUpperCase());
    if (Number.isFinite(value)) return Math.round(value * Math.pow(1024, unit + 1));
  }
  const plain = /(?:^|\s)(\d{1,3}(?:,\d{3})+|\d{2,})\s*B?(?=\s|$)/.exec(text);
  if (plain) return Number(plain[1].replace(/,/g, ''));
  return null;
}

/* ---------------- nginx JSON ---------------- */

async function listNginxJson(source, path) {
  const url = buildUrl(source, path, { dir: true });
  const res = await upstreamFetch(source, url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `文件源返回 ${res.status}`);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new HttpError(502, '文件源未返回 JSON，请确认 nginx 已设置 autoindex_format json');
  }
  const items = Array.isArray(data) ? data : data.items || [];
  return items
    .map((item) => {
      const rawName = String(item.name || '');
      const isDir = item.type === 'directory' || item.type === 'dir' || rawName.endsWith('/');
      const name = rawName.replace(/\/$/, '');
      if (!name || name === '.' || name === '..' || name.includes('/')) return null;
      return entryFor(dirOf(path), name, isDir, item.size, parseDateLoose(item.mtime));
    })
    .filter(Boolean);
}

/* ---------------- WebDAV ---------------- */

const PROPFIND_BODY =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<d:propfind xmlns:d="DAV:"><d:prop>' +
  '<d:displayname/><d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:getcontenttype/>' +
  '</d:prop></d:propfind>';

async function listWebdav(source, path) {
  const url = buildUrl(source, path, { dir: true });
  const dirPrefix = normalizeEncoding(new URL(url).pathname);
  const res = await upstreamFetch(source, url, {
    method: 'PROPFIND',
    headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8', accept: 'application/xml, text/xml' },
    body: PROPFIND_BODY,
  });
  if (res.status === 405 || res.status === 501) throw new HttpError(502, '该地址不支持 WebDAV PROPFIND');
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, `文件源拒绝访问（${res.status}），请检查 Basic 认证`);
  }
  if (res.status === 404) throw new HttpError(404, '目录不存在');
  if (!res.ok && res.status !== 207) throw new HttpError(502, `文件源返回 ${res.status}`);

  const xml = await res.text();
  const blocks = xml.split(/<\/(?:[\w.-]+:)?response>/i);
  const entries = [];
  const seen = new Set();

  for (const block of blocks) {
    const hrefMatch = /<(?:[\w.-]+:)?href[^>]*>\s*([^<]+?)\s*</i.exec(block);
    if (!hrefMatch) continue;
    let hrefPath;
    try {
      hrefPath = normalizeEncoding(new URL(decodeEntities(hrefMatch[1]), url).pathname);
    } catch {
      continue;
    }
    if (!hrefPath.startsWith(dirPrefix) || hrefPath === dirPrefix) continue;

    let rest = hrefPath.slice(dirPrefix.length);
    const isDir = /<(?:[\w.-]+:)?collection\b/i.test(block) || rest.endsWith('/');
    if (isDir && !rest.endsWith('/')) rest += '/';
    let name;
    try {
      name = decodeURIComponent(rest.replace(/\/$/, ''));
    } catch {
      continue;
    }
    if (!name || name.includes('/') || name === '.' || name === '..' || seen.has(name)) continue;
    seen.add(name);

    const sizeMatch = /<(?:[\w.-]+:)?getcontentlength[^>]*>\s*(\d+)\s*</i.exec(block);
    const dateMatch = /<(?:[\w.-]+:)?getlastmodified[^>]*>\s*([^<]+?)\s*</i.exec(block);
    entries.push(entryFor(dirOf(path), name, isDir, sizeMatch ? Number(sizeMatch[1]) : null, parseDateLoose(dateMatch && dateMatch[1])));
  }

  return entries;
}

/* ---------------- JSON 清单 ---------------- */

function manifestUrl(source, path) {
  if (source.baseUrl.includes('{path}')) {
    return source.baseUrl.replace(/\{path\}/g, encodeSegments(path));
  }
  const url = new URL(source.baseUrl);
  url.searchParams.set('path', path);
  return url.toString();
}

async function listManifest(source, path) {
  const url = manifestUrl(source, path);
  const res = await upstreamFetch(source, url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new HttpError(res.status === 404 ? 404 : 502, `清单接口返回 ${res.status}`);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new HttpError(502, '清单接口返回的不是合法 JSON');
  }
  const items = Array.isArray(data) ? data : data.items || data.files || data.children || [];
  if (!Array.isArray(items)) throw new HttpError(502, '清单接口需返回数组或 { items: [] }');

  return items
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const rawName = String(item.name || item.filename || '');
      const isDir = item.type === 'dir' || item.type === 'directory' || item.isDir === true || rawName.endsWith('/');
      const name = rawName.replace(/\/$/, '');
      if (!name || name === '.' || name === '..' || name.includes('/')) return null;
      const entry = entryFor(dirOf(path), name, isDir, item.size, parseDateLoose(item.mtime || item.modified || item.date));
      if (item.url) {
        try {
          entry.rawUrl = new URL(String(item.url), url).toString();
        } catch {
          /* ignore */
        }
      }
      return entry;
    })
    .filter(Boolean);
}

/* ---------------- 通用小工具 ---------------- */

function dirOf(path) {
  return path || '/';
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const pad2 = (value) => String(value).padStart(2, '0');

function padTime(value) {
  const [hour, rest] = String(value).split(':');
  return `${pad2(hour)}:${rest.length === 2 ? `${rest}:00` : rest}`;
}

function matchDateToken(text) {
  const iso = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(text);
  if (iso) return `${iso[1]}T${iso[2]}`;
  const ymd = /(\d{4})[./](\d{1,2})[./](\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?)/.exec(text);
  if (ymd) return `${ymd[1]}-${pad2(ymd[2])}-${pad2(ymd[3])}T${padTime(ymd[4])}`;
  const nginx = /(\d{1,2})-([A-Za-z]{3})-(\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)/.exec(text);
  if (nginx) {
    const month = MONTHS[nginx[2].toLowerCase()];
    if (month != null) {
      const day = pad2(nginx[1]);
      return `${nginx[3]}-${pad2(month + 1)}-${day}T${padTime(nginx[4])}`;
    }
  }
  return null;
}

function parseDateLoose(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return value > 1e12 ? Math.round(value) : Math.round(value * 1000);
  const text = String(value).trim();
  if (/^\d+$/.test(text)) {
    const num = Number(text);
    return num > 1e12 ? num : num * 1000;
  }
  const direct = Date.parse(text);
  if (Number.isFinite(direct)) return direct;
  const normalized = matchDateToken(text);
  if (!normalized) return null;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}


/* ---------------- 写操作（管理员） ---------------- */
const WRITE_TIMEOUT = 300000;

function writeContentType(value, path) {
  const type = String(value || '').trim();
  if (type && type.includes('/') && type !== 'application/octet-stream') return type.slice(0, 200);
  const ext = String(path).split('.').pop().toLowerCase();
  const map = {
    txt: 'text/plain; charset=utf-8',
    md: 'text/markdown; charset=utf-8',
    json: 'application/json; charset=utf-8',
    html: 'text/html; charset=utf-8',
    css: 'text/css; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    pdf: 'application/pdf',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

export async function uploadFile(env, source, path, body, contentType) {
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能上传或修改', 'readonly_source');
  const type = writeContentType(contentType, path);

  if (source.type === 'r2') {
    const bucket = getBucket(env, source);
    await bucket.put(r2Key(source, path), body, { httpMetadata: { contentType: type } });
    return { path, size: null };
  }

  const url = buildUrl(source, path);
  const res = await upstreamFetch(source, url, {
    method: 'PUT',
    body,
    headers: { 'content-type': type },
    timeout: WRITE_TIMEOUT,
  });
  if (!res.ok) throw new HttpError(502, `写入文件源失败（${res.status}）`);
  return { path, size: null };
}

export async function deleteFile(env, source, path) {
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能删除文件', 'readonly_source');

  if (source.type === 'r2') {
    const bucket = getBucket(env, source);
    const key = r2Key(source, path);
    const head = await bucket.head(key);
    if (!head) throw new HttpError(404, '文件不存在');
    await bucket.delete(key);
    return { path };
  }

  const res = await upstreamFetch(source, buildUrl(source, path), { method: 'DELETE', timeout: WRITE_TIMEOUT });
  if (res.status === 404) throw new HttpError(404, '文件不存在');
  if (!res.ok && res.status !== 204) throw new HttpError(502, `删除失败（${res.status}）`);
  return { path };
}

export async function moveFile(env, source, from, to) {
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能重命名文件', 'readonly_source');

  if (source.type === 'r2') {
    const bucket = getBucket(env, source);
    const sourceKey = r2Key(source, from);
    const targetKey = r2Key(source, to);
    const object = await bucket.get(sourceKey);
    if (!object) throw new HttpError(404, '文件不存在');
    if (await bucket.head(targetKey)) throw new HttpError(409, '目标位置已有同名文件', 'exists');
    await bucket.put(targetKey, object.body, {
      httpMetadata: object.httpMetadata,
      customMetadata: object.customMetadata,
    });
    await bucket.delete(sourceKey);
    return { from, to };
  }

  const res = await upstreamFetch(source, buildUrl(source, from), {
    method: 'MOVE',
    headers: {
      destination: buildUrl(source, to),
      overwrite: 'F',
    },
    timeout: WRITE_TIMEOUT,
  });
  if (res.status === 404) throw new HttpError(404, '文件不存在');
  if (res.status === 409 || res.status === 412) throw new HttpError(409, '目标位置已有同名文件', 'exists');
  if (!res.ok && res.status !== 201 && res.status !== 204) throw new HttpError(502, `重命名失败（${res.status}）`);
  return { from, to };
}

export async function createFolder(env, source, path) {
  if (!canMkdir(source)) throw new HttpError(400, '该文件源不支持新建文件夹');
  const res = await upstreamFetch(source, buildUrl(source, path, { dir: true }), {
    method: 'MKCOL',
    timeout: WRITE_TIMEOUT,
  });
  if (res.status === 405) throw new HttpError(409, '目录已存在', 'exists');
  if (!res.ok && res.status !== 201) throw new HttpError(502, `新建文件夹失败（${res.status}）`);
  return { path };
}
