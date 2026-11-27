#!/usr/bin/env node
// vhostea 独立服务器
// - 复用 Cloudflare Pages Functions 的全部 API 逻辑
// - 默认监听 28090 端口，默认启用 TLS（自动生成自签证书）实现加密收发
// - 额外提供分块断点续传接口（见 README「断点续传」）
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto, { webcrypto } from 'node:crypto';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { onRequest } from '../functions/api/[[path]].js';
import { getSession } from '../functions/_lib/auth.js';
import { HttpError } from '../functions/_lib/http.js';
import { applyUpstreamAuth, isWritable, loadSources, normalizePath, resolveFileUrl } from '../functions/_lib/sources.js';
import { createUploadStore } from './upload-store.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

/* ---------------- 配置 ---------------- */

function parseDotenv(text) {
  const out = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\"/g, '"');
    } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    out[match[1]] = value;
  }
  return out;
}

// 读取顺序：.dev.vars → .env → server/.env，后者覆盖前者；已存在的环境变量优先
for (const rel of ['.dev.vars', '.env', 'server/.env']) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) continue;
  try {
    const parsed = parseDotenv(fs.readFileSync(file, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch (err) {
    console.warn(`读取 ${rel} 失败：${err.message}`);
  }
}

const CONFIG = {
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || process.env.VHOSTEA_PORT || 28090),
  tls: String(process.env.TLS || 'auto').toLowerCase(),
  certDir: process.env.TLS_DIR ? path.resolve(ROOT, process.env.TLS_DIR) : path.join(HERE, 'certs'),
  certDays: Number(process.env.TLS_DAYS || 3650),
  certSan: process.env.TLS_SAN || 'DNS:localhost,IP:127.0.0.1',
  autoCert: String(process.env.TLS_AUTO_CERT || 'on').toLowerCase() !== 'off',
  dataDir: path.resolve(ROOT, process.env.VHOSTEA_DATA || 'data'),
  trustProxy: String(process.env.TRUST_PROXY || '').toLowerCase() === '1',
  chunkSize: Math.max(Number(process.env.UPLOAD_CHUNK_MB || 32), 1) * 1024 * 1024,
  // 直连服务器单文件上限 500GB（500 × 1024MB）；Cloudflare Pages 代理仍受 Pages 限制
  maxBytes: Math.max(Number(process.env.MAX_UPLOAD_MB || 512000), 1) * 1024 * 1024,
};

// 整文件 PUT 只用于编辑器保存/兼容，避免把超大文件读进内存
const LEGACY_UPLOAD_BYTES = 128 * 1024 * 1024;
// 超过该体积的最终写入改用 node:http(s) 直连，避免内置 fetch 的 5 分钟响应头超时
const LARGE_UPLOAD_BYTES = Math.max(Number(process.env.LARGE_UPLOAD_DIRECT_MB || 1024), 1) * 1024 * 1024;

/* ---------------- 文件型 KV（让网页端可以管理文件源） ---------------- */

function createKvStore(file) {
  let data = {};
  try {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) data = stored;
  } catch {
    data = {};
  }

  let chain = Promise.resolve();
  function persist(next) {
    chain = chain
      .then(async () => {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        await fsp.writeFile(tmp, JSON.stringify(next, null, 2));
        await fsp.rename(tmp, file);
      })
      .catch((err) => console.error('保存 KV 失败', err));
    return chain;
  }

  return {
    async get(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    async put(key, value) {
      data[key] = String(value);
      await persist(data);
      return null;
    },
    async delete(key) {
      delete data[key];
      await persist(data);
      return null;
    },
  };
}

async function ensureSessionSecret(env) {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return;
  const file = path.join(CONFIG.dataDir, 'session.secret');
  try {
    const stored = (await fsp.readFile(file, 'utf8')).trim();
    if (stored.length >= 32) {
      env.SESSION_SECRET = stored;
      return;
    }
  } catch {
    /* 首次启动时生成 */
  }
  const secret = crypto.randomBytes(32).toString('hex');
  await fsp.mkdir(CONFIG.dataDir, { recursive: true });
  await fsp.writeFile(file, secret, { mode: 0o600 });
  env.SESSION_SECRET = secret;
  console.log(`已生成 SESSION_SECRET 并保存到 ${file}`);
}

/* ---------------- TLS ---------------- */

async function resolveTls() {
  if (CONFIG.tls === 'off') return null;

  const certPath = process.env.TLS_CERT ? path.resolve(ROOT, process.env.TLS_CERT) : path.join(CONFIG.certDir, 'cert.pem');
  const keyPath = process.env.TLS_KEY ? path.resolve(ROOT, process.env.TLS_KEY) : path.join(CONFIG.certDir, 'key.pem');

  try {
    const [cert, key] = await Promise.all([fsp.readFile(certPath), fsp.readFile(keyPath)]);
    return { cert, key };
  } catch {
    /* 继续尝试生成自签证书 */
  }

  if (!CONFIG.autoCert) {
    if (CONFIG.tls === 'on') throw new Error('TLS 已开启，但未找到证书且 TLS_AUTO_CERT=off');
    console.warn('未找到 TLS 证书，回退到 HTTP 明文模式');
    return null;
  }

  try {
    await fsp.mkdir(CONFIG.certDir, { recursive: true });
    await execFileAsync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      String(CONFIG.certDays),
      '-subj',
      '/CN=vhostea',
      '-addext',
      `subjectAltName=${CONFIG.certSan}`,
    ]);
    const [cert, key] = await Promise.all([fsp.readFile(certPath), fsp.readFile(keyPath)]);
    console.log(`已生成自签 TLS 证书：${certPath}`);
    return { cert, key };
  } catch (err) {
    if (CONFIG.tls === 'on') throw err;
    console.warn(`自动生成自签证书失败，回退到 HTTP：${err.message}`);
    return null;
  }
}

/* ---------------- HTTP 小工具 ---------------- */

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('content-length', body.length);
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      req.resume();
      reject(new Error('BODY_TOO_LARGE'));
      return;
    }
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > limit) {
        failed = true;
        chunks.length = 0;
        reject(new Error('BODY_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!failed) reject(err);
    });
  });
}

function clientIp(req) {
  const raw = req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

async function sendResponse(res, response) {
  res.statusCode = response.status;
  for (const [key, value] of response.headers) {
    if (key.toLowerCase() === 'set-cookie') continue;
    res.setHeader(key, value);
  }
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (!cookies.length) {
    const single = response.headers.get('set-cookie');
    if (single) cookies.push(single);
  }
  if (cookies.length) res.setHeader('set-cookie', cookies);

  if (!response.body || response.status === 204 || response.status === 304) {
    res.end();
    return;
  }
  const stream = Readable.fromWeb(response.body);
  stream.on('error', (err) => {
    console.error('响应流错误', err);
    res.destroy(err);
  });
  stream.pipe(res);
}

/* ---------------- 静态资源 ---------------- */

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    res.end('Bad Request');
    return;
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  if (pathname.endsWith('/')) pathname += 'index.html';

  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Not Found');
    return;
  }
  if (!stat.isFile()) {
    res.statusCode = 404;
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('content-type', STATIC_TYPES[ext] || 'application/octet-stream');
  res.setHeader('content-length', stat.size);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('cache-control', ext === '.html' ? 'no-cache' : 'public, max-age=3600');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

/* ---------------- 写入文件源 ---------------- */

const WRITE_TYPES = {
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

function mimeFor(target) {
  const ext = String(target).split('.').pop().toLowerCase();
  return WRITE_TYPES[ext] || 'application/octet-stream';
}

function getSource(sources, id) {
  const source = sources.find((item) => item.id === id);
  if (!source) throw new HttpError(404, '文件源不存在');
  return source;
}

async function putBufferToSource(source, target, buffer, type) {
  if (source.type === 'r2') {
    throw new HttpError(400, '独立服务器不支持 R2 绑定，请使用 WebDAV 等可写文件源', 'r2_unsupported');
  }
  const url = await resolveFileUrl(source, target);
  const headers = applyUpstreamAuth(source, new Headers());
  headers.set('content-type', type || mimeFor(target));
  const upstream = await fetch(url, { method: 'PUT', headers, body: buffer });
  if (!upstream.ok) throw new HttpError(502, `写入文件源失败（${upstream.status}）`);
}

async function putFileToSource(source, target, filePath, size) {
  if (source.type === 'r2') {
    throw new HttpError(400, '独立服务器不支持 R2 绑定，请使用 WebDAV 等可写文件源', 'r2_unsupported');
  }
  const url = await resolveFileUrl(source, target);
  const headers = applyUpstreamAuth(source, new Headers());
  headers.set('content-type', mimeFor(target));
  headers.set('content-length', String(size));

  // 超大文件用 node:http(s) 直连，避免内置 fetch 对长时间上传的响应头超时
  if (size > LARGE_UPLOAD_BYTES) {
    await putFileDirect(url, headers, filePath);
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 24 * 60 * 60 * 1000);
  try {
    const upstream = await fetch(url, {
      method: 'PUT',
      headers,
      body: Readable.toWeb(fs.createReadStream(filePath)),
      duplex: 'half',
      signal: controller.signal,
    });
    if (!upstream.ok) throw new HttpError(502, `写入文件源失败（${upstream.status}）`);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, `写入文件源失败：${err.message || '网络错误'}`);
  } finally {
    clearTimeout(timer);
  }
}

// 500GB 级上传：流式直连 WebDAV，不占用内存，也不受 fetch 默认超时限制
function putFileDirect(url, headers, filePath) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(url);
    } catch {
      reject(new HttpError(502, '文件源地址无效'));
      return;
    }

    const mod = target.protocol === 'https:' ? https : http;
    const request = mod.request(
      target,
      { method: 'PUT', headers: Object.fromEntries(headers.entries()) },
      (response) => {
        response.resume();
        const status = response.statusCode || 0;
        if (status >= 300 && status < 400) {
          request.destroy();
          reject(new HttpError(502, '文件源返回重定向，请把文件源地址改为最终 WebDAV 地址'));
          return;
        }
        if (status >= 200 && status < 300) {
          resolve();
        } else {
          request.destroy();
          reject(new HttpError(502, `写入文件源失败（${status}）`));
        }
      },
    );

    // 24 小时内没有完成则中止，避免进程被僵死连接占住
    const timer = setTimeout(() => request.destroy(new Error('写入超时')), 24 * 60 * 60 * 1000);
    request.on('close', () => clearTimeout(timer));
    request.on('error', (err) => {
      clearTimeout(timer);
      reject(err instanceof HttpError ? err : new HttpError(502, `写入文件源失败：${err.message || '网络错误'}`));
    });

    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      clearTimeout(timer);
      request.destroy();
      reject(new HttpError(502, `读取临时文件失败：${err.message}`));
    });
    stream.pipe(request);
  });
}

/* ---------------- 鉴权 ---------------- */

async function requireAdmin(req, url, env) {
  const session = await getSession(env, new Request(url, { headers: req.headers }));
  if (!session) throw new HttpError(401, '登录状态已失效，请重新登录', 'unauthorized');
  if (session.role !== 'admin') throw new HttpError(403, '当前账号无权执行此操作', 'forbidden');
  if (req.headers['x-requested-with'] !== 'vhostea') {
    throw new HttpError(403, '请求校验失败，请刷新页面后重试', 'csrf');
  }
  return session;
}

/* ---------------- 断点续传接口 ---------------- */

async function handleUploadSession(route, req, res, url, ctx) {
  await requireAdmin(req, url, ctx.env);
  const method = req.method.toUpperCase();

  if (route === 'upload/session/abort') {
    if (method !== 'POST') throw new HttpError(405, `不支持 ${method} 方法`, 'method_not_allowed');
    await ctx.store.remove(url.searchParams.get('id') || '');
    return sendJson(res, 200, { ok: true });
  }

  if (route === 'upload/session/complete') {
    if (method !== 'POST') throw new HttpError(405, `不支持 ${method} 方法`, 'method_not_allowed');
    const id = url.searchParams.get('id') || '';
    let finished;
    try {
      finished = await ctx.store.finish(id);
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    const source = getSource(await loadSources(ctx.env), finished.meta.src);
    if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能上传文件', 'readonly_source');
    const target = normalizePath(finished.meta.path);
    await putFileToSource(source, target, finished.partPath, finished.meta.size);
    await ctx.store.remove(id);
    return sendJson(res, 200, { ok: true, path: target, size: finished.meta.size });
  }

  if (route !== 'upload/session') throw new HttpError(404, '接口不存在');

  if (method === 'POST') {
    const raw = await readBody(req, 64 * 1024);
    let body;
    try {
      body = JSON.parse(raw.toString('utf8') || '{}');
    } catch {
      throw new HttpError(400, '请求体不是合法的 JSON');
    }
    const source = getSource(await loadSources(ctx.env), String(body.src || ''));
    if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能上传文件', 'readonly_source');
    const target = normalizePath(body.path || '');
    if (target === '/') throw new HttpError(400, '缺少文件路径');

    let result;
    try {
      result = await ctx.store.init({ src: source.id, path: target, size: body.size, mtime: body.mtime, name: body.name });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (method === 'GET') {
    const result = await ctx.store.status(url.searchParams.get('id') || '');
    if (!result) throw new HttpError(404, '上传会话不存在或已过期');
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (method === 'PATCH') {
    const id = url.searchParams.get('id') || '';
    const offset = Number(url.searchParams.get('offset'));
    if (!Number.isFinite(offset) || offset < 0) throw new HttpError(400, '缺少上传偏移量');
    const buffer = await readBody(req, ctx.store.chunkSize + 1024 * 1024);
    let result;
    try {
      result = await ctx.store.append(id, offset, buffer);
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    if (result.missing) throw new HttpError(404, '上传会话不存在或已过期');
    if (result.conflict) return sendJson(res, 409, { ok: false, error: '上传偏移量不一致', offset: result.offset });
    return sendJson(res, 200, { ok: true, offset: result.offset });
  }

  if (method === 'DELETE') {
    await ctx.store.remove(url.searchParams.get('id') || '');
    return sendJson(res, 200, { ok: true });
  }

  throw new HttpError(405, `不支持 ${method} 方法`, 'method_not_allowed');
}

/* ---------------- 兼容整文件 PUT ---------------- */

async function handleLegacyUpload(req, res, url, ctx) {
  if (req.method.toUpperCase() !== 'PUT') throw new HttpError(405, '不支持该方法', 'method_not_allowed');
  await requireAdmin(req, url, ctx.env);

  const source = getSource(await loadSources(ctx.env), url.searchParams.get('src') || '');
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能上传文件', 'readonly_source');
  const target = normalizePath(url.searchParams.get('path') || '');
  if (target === '/') throw new HttpError(400, '缺少文件路径');

  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > LEGACY_UPLOAD_BYTES) {
    throw new HttpError(413, '整文件上传最多 128MB，请使用分块断点续传接口上传大文件', 'too_large');
  }

  const buffer = await readBody(req, LEGACY_UPLOAD_BYTES);
  await putBufferToSource(source, target, buffer, req.headers['content-type']);
  return sendJson(res, 200, { ok: true, path: target, size: buffer.length });
}

/* ---------------- API 转发给 Pages Functions ---------------- */

async function forwardToFunctions(req, res, url, ctx) {
  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await readBody(req, 2 * 1024 * 1024) : undefined;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value) continue;
    if (['host', 'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'expect', 'upgrade'].includes(key)) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
  }
  // 用真实连接地址覆盖客户端可伪造的头，防止靠轮换 X-Forwarded-For 绕过登录限流。
  // 只有显式 TRUST_PROXY=1（部署在 nginx 等反向代理后）才信任转发头。
  const forwarded = req.headers['x-forwarded-for'];
  const trustIp = CONFIG.trustProxy && forwarded ? String(forwarded).split(',')[0].trim() : '';
  headers.set('cf-connecting-ip', trustIp || clientIp(req));
  headers.delete('x-forwarded-for');

  const request = new Request(url.toString(), {
    method,
    headers,
    body: body && body.length ? body : undefined,
  });
  const response = await onRequest({ request, env: ctx.env, waitUntil: () => {} });
  await sendResponse(res, response);
}

async function handleApi(req, res, url, ctx) {
  const route = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

  try {
    if (route === 'capabilities') {
      if (req.method.toUpperCase() !== 'GET') throw new HttpError(405, '不支持该方法', 'method_not_allowed');
      return sendJson(res, 200, {
        resumableUpload: true,
        chunkSize: ctx.store.chunkSize,
        maxUploadBytes: ctx.store.maxBytes,
        encrypted: ctx.scheme === 'https',
      });
    }

    if (route === 'upload/session' || route === 'upload/session/complete' || route === 'upload/session/abort') {
      return await handleUploadSession(route, req, res, url, ctx);
    }

    if (route === 'upload') return await handleLegacyUpload(req, res, url, ctx);

    return await forwardToFunctions(req, res, url, ctx);
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message, code: err.code || undefined });
    if (err && err.message === 'BODY_TOO_LARGE') return sendJson(res, 413, { error: '请求体过大' });
    console.error('API 处理失败', err);
    if (!res.headersSent) return sendJson(res, 500, { error: '服务器内部错误' });
    res.destroy(err);
  }
}

async function handle(req, res, ctx) {
  try {
    const url = new URL(req.url, `${ctx.scheme}://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url, ctx);
      return;
    }
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('请求处理失败', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('Internal Server Error');
    } else {
      res.destroy(err);
    }
  }
}

/* ---------------- 启动 ---------------- */

async function main() {
  await fsp.mkdir(CONFIG.dataDir, { recursive: true });

  const env = {
    ...process.env,
    KV: createKvStore(path.join(CONFIG.dataDir, 'kv.json')),
  };
  await ensureSessionSecret(env);

  const store = await createUploadStore({
    dir: path.join(CONFIG.dataDir, 'uploads'),
    chunkSize: CONFIG.chunkSize,
    maxBytes: CONFIG.maxBytes,
  });
  store.gc().catch(() => {});
  setInterval(() => store.gc().catch(() => {}), 6 * 60 * 60 * 1000).unref();

  const tls = await resolveTls();
  const scheme = tls ? 'https' : 'http';
  const ctx = { env, store, scheme };
  const handler = (req, res) => {
    handle(req, res, ctx);
  };

  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });

  server.listen(CONFIG.port, CONFIG.host, () => {
    const shown = CONFIG.host === '0.0.0.0' || CONFIG.host === '::' ? 'localhost' : CONFIG.host;
    console.log('');
    console.log(`vhostea 服务器已启动：${scheme}://${shown}:${CONFIG.port}`);
    console.log(`加密收发：${tls ? 'TLS 已启用（自签证书）' : '未启用（TLS=off）'}`);
    console.log(`数据目录：${CONFIG.dataDir}`);
    console.log(
      `断点续传：单块 ${Math.round(CONFIG.chunkSize / 1024 / 1024)}MB，单文件上限 ${Math.round(CONFIG.maxBytes / 1024 / 1024 / 1024)}GB`,
    );
    if (!env.AUTH_PASSWORD && !env.AUTH_PASSWORD_HASH) {
      console.warn('提示：尚未配置 AUTH_PASSWORD / AUTH_PASSWORD_HASH，登录会失败。');
    }
    console.log('');
  });

  const shutdown = () => {
    console.log('\n正在关闭服务器…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('服务器启动失败：', err);
  process.exit(1);
});
