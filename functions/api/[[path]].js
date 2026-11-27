// API 路由入口：/api/*
import { HttpError, json, readJson } from '../_lib/http.js';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USER_POLICY,
  checkLocked,
  clearSessionCookie,
  clientIpFrom,
  failureDelay,
  getSession,
  isAuthConfigured,
  issueSessionCookie,
  lockMessage,
  noteFailure,
  noteSuccess,
  setAdminPassword,
  verifyCredentials,
} from '../_lib/auth.js';
import {
  SOURCE_TYPES,
  canMkdir,
  createFolder,
  deleteFile,
  isWritable,
  listDirectory,
  loadSources,
  moveFile,
  normalizePath,
  normalizeSource,
  parentPath,
  publicSource,
  saveSources,
  uploadFile,
} from '../_lib/sources.js';
import { proxyFile, readTextPreview } from '../_lib/proxy.js';

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

  try {
    return await dispatch(route, request, env, url);
  } catch (err) {
    if (err instanceof HttpError) {
      return json(
        { error: err.message, code: err.code || undefined },
        { status: err.status, headers: err.headers || undefined },
      );
    }
    console.error('Unhandled API error', err);
    return json({ error: '服务器内部错误' }, { status: 500 });
  }
}

async function dispatch(route, request, env, url) {
  const method = request.method.toUpperCase();

  if (route === 'health') {
    requireMethod(method, ['GET']);
    return json({ ok: true, time: new Date().toISOString() });
  }

  if (route === 'capabilities') {
    requireMethod(method, ['GET']);
    return json({
      resumableUpload: false,
      chunkSize: 4 * 1024 * 1024,
      maxUploadBytes: MAX_UPLOAD_BYTES,
      encrypted: false,
    });
  }

  if (route === 'login') {
    requireMethod(method, ['POST']);
    return login(request, env, url);
  }

  if (route === 'logout') {
    requireMethod(method, ['POST']);
    return json({ ok: true }, { headers: { 'set-cookie': clearSessionCookie(request.url) } });
  }

  if (route === 'me') {
    requireMethod(method, ['GET']);
    const session = await getSession(env, request);
    return json({
      authenticated: !!session,
      username: session ? session.username : null,
      role: session ? 'admin' : null,
      canWrite: !!session,
      authConfigured: await isAuthConfigured(env),
      passwordMinLength: PASSWORD_MIN_LENGTH,
      passwordMaxLength: PASSWORD_MAX_LENGTH,
      storage: !!env.KV,
    });
  }

  // 浏览、预览、下载对所有人开放；写入与管理接口仍要求管理员会话
  if (route === 'sources') {
    requireMethod(method, ['GET']);
    const sources = await loadSources(env);
    return json({
      sources: sources.map(publicSource),
      storage: !!env.KV,
    });
  }

  if (route === 'list') {
    requireMethod(method, ['GET']);
    return handleList(request, env, url);
  }

  if (route === 'raw') {
    requireMethod(method, ['GET', 'HEAD']);
    return handleRaw(request, env, url);
  }

  if (route === 'text') {
    requireMethod(method, ['GET']);
    return handleText(request, env, url);
  }

  const session = await getSession(env, request);
  if (!session) throw new HttpError(401, '登录状态已失效，请重新登录', 'unauthorized');

  if (route === 'upload') {
    requireMethod(method, ['PUT']);
    return handleUpload(request, env, url, session);
  }

  if (route === 'mkdir') {
    requireMethod(method, ['POST']);
    return handleMkdir(request, env, session);
  }

  if (route === 'rename') {
    requireMethod(method, ['POST']);
    return handleRename(request, env, session);
  }

  if (route === 'delete') {
    requireMethod(method, ['POST']);
    return handleDelete(request, env, session);
  }

  if (route === 'admin/sources') {
    requireMethod(method, ['GET', 'POST']);
    requireAdmin(session);
    return handleAdminSources(request, env, method);
  }

  if (route === 'admin/test') {
    requireMethod(method, ['POST']);
    requireAdmin(session);
    return handleAdminTest(request, env);
  }

  if (route === 'admin/password') {
    requireMethod(method, ['POST']);
    requireAdmin(session);
    return handleAdminPassword(request, env, session);
  }

  throw new HttpError(404, '接口不存在');
}

/* ---------------- 基础工具 ---------------- */

function requireMethod(method, allowed) {
  if (!allowed.includes(method)) {
    throw new HttpError(405, `不支持 ${method} 方法`, 'method_not_allowed');
  }
}

function requireCsrfHeader(request) {
  if (request.headers.get('x-requested-with') !== 'vhostea') {
    throw new HttpError(403, '请求校验失败，请刷新页面后重试', 'csrf');
  }
}

function requireAdmin(session) {
  if (!session || session.role !== 'admin') {
    throw new HttpError(403, '当前账号无权执行此操作', 'forbidden');
  }
}

const MAX_UPLOAD_BYTES = 95 * 1024 * 1024;

function getSourceOrThrow(sources, id) {
  const source = sources.find((item) => item.id === id);
  if (!source) throw new HttpError(404, '文件源不存在');
  return source;
}

/* ---------------- 登录 ---------------- */

async function login(request, env, url) {
  const body = await readJson(request, 4096);
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  const ipKey = `ip:${clientIpFrom(request)}`;
  const userKey = `user:${(username || '-').toLowerCase().slice(0, 120)}`;
  const locked = Math.max(checkLocked(ipKey), checkLocked(userKey));
  if (locked > 0) {
    throw new HttpError(429, lockMessage(locked), 'rate_limited', { 'retry-after': String(locked) });
  }

  let account = null;
  try {
    account = await verifyCredentials(env, username, password);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(500, '登录校验失败');
  }

  if (!account) {
    noteFailure(ipKey);
    noteFailure(userKey, USER_POLICY);
    await failureDelay();
    throw new HttpError(401, '账号或密码不正确', 'bad_credentials');
  }

  noteSuccess(ipKey);
  noteSuccess(userKey);
  const cookie = await issueSessionCookie(env, account.username, url.toString(), account.pv || 0);
  return json({ ok: true, username: account.username, role: account.role }, { headers: { 'set-cookie': cookie } });
}

/* ---------------- 文件列表 ---------------- */

async function handleList(request, env, url) {
  const id = url.searchParams.get('src') || '';
  const source = getSourceOrThrow(await loadSources(env), id);
  const path = normalizePath(url.searchParams.get('path') || '/');

  const entries = await listDirectory(env, source, path);
  entries.sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' });
  });

  return json({
    source: publicSource(source),
    path,
    parent: parentPath(path),
    entries: entries.map(({ rawUrl: _rawUrl, ...entry }) => entry),
  });
}

/* ---------------- 下载 / 预览 ---------------- */

async function handleRaw(request, env, url) {
  const id = url.searchParams.get('src') || '';
  const source = getSourceOrThrow(await loadSources(env), id);
  const path = normalizePath(url.searchParams.get('path') || '');
  if (path === '/') throw new HttpError(400, '缺少文件路径');
  const download = url.searchParams.get('dl') === '1';
  return proxyFile({ request, env, source, path, download });
}

async function handleText(request, env, url) {
  const id = url.searchParams.get('src') || '';
  const source = getSourceOrThrow(await loadSources(env), id);
  const path = normalizePath(url.searchParams.get('path') || '');
  if (path === '/') throw new HttpError(400, '缺少文件路径');
  const result = await readTextPreview({ env, source, path });
  return json(result);
}

/* ---------------- 上传 / 修改 ---------------- */

async function handleUpload(request, env, url, session) {
  requireAdmin(session);
  requireCsrfHeader(request);

  const id = url.searchParams.get('src') || '';
  const source = getSourceOrThrow(await loadSources(env), id);
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能上传文件', 'readonly_source');

  const path = normalizePath(url.searchParams.get('path') || '');
  if (path === '/') throw new HttpError(400, '缺少文件路径');

  const length = Number(request.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_UPLOAD_BYTES) {
    throw new HttpError(413, '单次上传不能超过 95MB', 'too_large');
  }

  const body = request.body || new Uint8Array();
  const result = await uploadFile(env, source, path, body, request.headers.get('content-type') || '');
  return json({ ok: true, ...result });
}

async function handleMkdir(request, env, session) {
  requireAdmin(session);
  requireCsrfHeader(request);
  const body = await readJson(request, 8 * 1024);
  const source = getSourceOrThrow(await loadSources(env), String(body.src || ''));
  if (!canMkdir(source)) throw new HttpError(400, '该文件源不支持新建文件夹');

  const path = normalizePath(body.path || '');
  if (path === '/') throw new HttpError(400, '缺少目录路径');
  const result = await createFolder(env, source, path);
  return json({ ok: true, ...result });
}

async function handleRename(request, env, session) {
  requireAdmin(session);
  requireCsrfHeader(request);
  const body = await readJson(request, 8 * 1024);
  const source = getSourceOrThrow(await loadSources(env), String(body.src || ''));
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能重命名文件', 'readonly_source');

  const from = normalizePath(body.from || '');
  const to = normalizePath(body.to || '');
  if (from === '/' || to === '/') throw new HttpError(400, '缺少文件路径');
  if (from === to) throw new HttpError(400, '新名称与原名称相同');

  const result = await moveFile(env, source, from, to);
  return json({ ok: true, ...result });
}

async function handleDelete(request, env, session) {
  requireAdmin(session);
  requireCsrfHeader(request);
  const body = await readJson(request, 8 * 1024);
  const source = getSourceOrThrow(await loadSources(env), String(body.src || ''));
  if (!isWritable(source)) throw new HttpError(403, '该文件源为只读，不能删除文件', 'readonly_source');

  const path = normalizePath(body.path || '');
  if (path === '/') throw new HttpError(400, '缺少文件路径');
  const result = await deleteFile(env, source, path);
  return json({ ok: true, ...result });
}

/* ---------------- 文件源管理 ---------------- */

async function handleAdminSources(request, env, method) {
  const sources = await loadSources(env);

  if (method === 'GET') {
    return json({
      sources,
      storage: !!env.KV,
      types: SOURCE_TYPES,
    });
  }

  requireCsrfHeader(request);
  const body = await readJson(request, 64 * 1024);
  const saved = await saveSources(env, body.sources || []);
  return json({ ok: true, sources: saved, storage: !!env.KV });
}

async function handleAdminPassword(request, env, session) {
  requireCsrfHeader(request);

  const ipKey = `pw:${clientIpFrom(request)}`;
  const userKey = `pwuser:${session.username}`;
  const locked = Math.max(checkLocked(ipKey), checkLocked(userKey));
  if (locked > 0) {
    throw new HttpError(429, lockMessage(locked), 'rate_limited', { 'retry-after': String(locked) });
  }

  const body = await readJson(request, 8 * 1024);
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  const account = await verifyCredentials(env, session.username, currentPassword);
  if (!account) {
    noteFailure(ipKey, { baseLockMs: 15 * 60 * 1000 });
    noteFailure(userKey, { ...USER_POLICY, baseLockMs: 15 * 60 * 1000 });
    await failureDelay();
    throw new HttpError(403, '当前密码不正确', 'bad_current_password');
  }
  noteSuccess(ipKey);
  noteSuccess(userKey);

  if (newPassword === currentPassword) {
    throw new HttpError(400, '新密码不能与当前密码相同', 'same_password');
  }

  await setAdminPassword(env, newPassword);
  // 旧会话全部作废，要求用新密码重新登录
  return json(
    { ok: true, message: '密码已更新，请重新登录' },
    { headers: { 'set-cookie': clearSessionCookie(request.url) } },
  );
}

async function handleAdminTest(request, env) {
  requireCsrfHeader(request);
  const body = await readJson(request, 32 * 1024);
  let source;
  try {
    source = normalizeSource(body.source || {}, 0);
  } catch (err) {
    return json({ ok: false, error: err.message });
  }
  const path = normalizePath(body.path || '/');
  try {
    const entries = await listDirectory(env, source, path);
    return json({
      ok: true,
      count: entries.length,
      path,
      sample: entries.slice(0, 8).map((item) => ({ name: item.name, dir: item.dir, size: item.size })),
    });
  } catch (err) {
    return json({ ok: false, error: err.message || '连接失败' });
  }
}
