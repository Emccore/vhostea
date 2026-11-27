#!/usr/bin/env node
// 端到端冒烟测试：需要先启动 mock 文件源（node tests/mock-origin.mjs）和本地站点（npm run dev）
// 用法：node tests/smoke.mjs   （可用 BASE / MOCK 环境变量覆盖默认地址）
const BASE = process.env.BASE || 'http://127.0.0.1:8788';
const MOCK = process.env.MOCK || 'http://127.0.0.1:9099';
const USER = process.env.AUTH_USER || 'admin';
const PASS = process.env.AUTH_PASSWORD || 'test-pass-123';

let cookie = '';
const STAMP = Date.now();
const SMOKE_DIR = `/smoke-folder-${STAMP}`;
const SMOKE_FILE = `/smoke-upload-${STAMP}.txt`;
const SMOKE_RENAMED = `/smoke-renamed-${STAMP}.txt`;
const SMOKE_R2 = `/smoke-r2-${STAMP}.txt`;
const SMOKE_R2_RENAMED = `/smoke-r2-renamed-${STAMP}.txt`;
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ' → ' + detail : ''}`);
  }
}

async function call(path, options = {}) {
  const headers = { 'x-requested-with': 'vhostea', ...(options.headers || {}) };
  if (options.noCsrf) delete headers['x-requested-with'];
  if (cookie) headers.cookie = cookie;
  if (options.body) headers['content-type'] = 'application/json';
  const res = await fetch(BASE + path, { ...options, headers, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const type = res.headers.get('content-type') || '';
  const body = type.includes('json') ? await res.json().catch(() => null) : await res.text();
  return { res, body, headers: res.headers };
}

async function upload(path, body, type = 'text/plain; charset=utf-8') {
  const res = await fetch(BASE + path, {
    method: 'PUT',
    headers: { cookie, 'x-requested-with': 'vhostea', 'content-type': type },
    body,
  });
  const data = await res.json().catch(() => null);
  return { res, body: data };
}

async function main() {
  console.log(`\nvhostea 冒烟测试 @ ${BASE}\n`);

  check('mock 文件源在线', (await fetch(MOCK + '/files/')).ok);

  let r = await call('/api/health');
  check('健康检查', r.res.status === 200 && r.body.ok);

  r = await call('/api/me');

  r = await call('/api/list?src=local&path=/');
  check('未登录访问被拒绝', r.res.status === 401);

  r = await call('/api/login', { method: 'POST', body: JSON.stringify({ username: USER, password: 'wrong-password' }) });
  check('错误密码登录失败', r.res.status === 401);

  r = await call('/api/login', { method: 'POST', body: JSON.stringify({ username: USER, password: PASS }) });
  check('正确密码登录成功', r.res.status === 200 && r.body.ok, JSON.stringify(r.body));
  check('会话 Cookie 为 HttpOnly', /HttpOnly/i.test(r.headers.get('set-cookie') || ''));

  r = await call('/api/sources');
  check('文件源列表', r.res.status === 200 && Array.isArray(r.body.sources) && r.body.sources.length >= 6);
  check('文件源不泄露密码', !JSON.stringify(r.body).includes('"password"'));
  check('文件源不泄露源站地址', !/baseUrl|"host"|127\.0\.0\.1:9099/.test(JSON.stringify(r.body)), JSON.stringify(r.body).slice(0, 200));

  r = await call('/api/list?src=local&path=/');
  const names = (r.body.entries || []).map((item) => item.name);
  check('HTML 目录索引解析', r.res.status === 200 && names.includes('hello.txt') && names.includes('docs'));
  check('目录项 size 为空而非 0', r.body.entries.find((item) => item.name === 'docs')?.size === null);
  check('文件大小解析', r.body.entries.find((item) => item.name === 'big.bin')?.size === 2097152);
  check('中文文件名解析', names.includes('会议纪要 2026.pdf'));

  r = await call('/api/list?src=local&path=/docs/');
  check('子目录（带尾斜杠）', r.res.status === 200 && r.body.path === '/docs');

  r = await call('/api/raw?src=local&path=/hello.txt');
  check('文件代理读取', r.res.status === 200 && String(r.body).includes('Hello vhostea'));
  check('默认 inline 展示', /inline/.test(r.headers.get('content-disposition') || ''));

  r = await call('/api/raw?src=local&path=/big.bin', { headers: { range: 'bytes=0-3' } });
  check('Range 透传 (206)', r.res.status === 206 && String(r.body) === 'AAAA', String(r.res.status));
  check('Content-Range 正确', r.headers.get('content-range') === 'bytes 0-3/2097152');

  r = await call('/api/raw?src=local&path=/big.bin', { headers: { range: 'bytes=99999999-' } });
  check('越界 Range 返回 416', r.res.status === 416);

  r = await call('/api/raw?src=local&path=/hello.txt&dl=1');
  check('下载模式 attachment', /attachment/.test(r.headers.get('content-disposition') || ''));

  r = await call('/api/raw?src=local&path=/app.js');
  check('脚本类强制下载', /attachment/.test(r.headers.get('content-disposition') || ''));
  check('脚本类改 MIME', (r.headers.get('content-type') || '').startsWith('application/octet-stream'));

  r = await call('/api/raw?src=local&path=' + encodeURIComponent('/../etc/passwd'));
  check('路径穿越被拦截', r.res.status === 400);

  r = await call('/api/raw?src=nope&path=/hello.txt');
  check('未知文件源 404', r.res.status === 404);

  r = await call('/api/raw?src=local&path=/nope.txt');
  check('不存在的文件 404', r.res.status === 404);

  r = await call('/api/list?src=jsonidx&path=/');
  check('nginx JSON 索引', r.res.status === 200 && r.body.entries.some((item) => item.name === 'hello.txt'));

  r = await call('/api/list?src=dav&path=/');
  check('WebDAV PROPFIND', r.res.status === 200 && r.body.entries.some((item) => item.dir && item.name === 'sub'));
  check('WebDAV 中文名', r.body.entries.some((item) => item.name === '计划 2027.txt'));

  r = await call('/api/list?src=manifest&path=/');
  check('JSON 清单', r.res.status === 200 && r.body.entries.some((item) => item.name === 'index.html'));

  r = await call('/api/raw?src=manifest&path=/index.html');
  check('清单条目按 url 下载', String(r.body).includes('<h1>manifest</h1>'));

  r = await call('/api/list?src=secure&path=/');
  check('Basic 认证文件源', r.res.status === 200 && r.body.entries.some((item) => item.name === 'secret.txt'));

  r = await call('/api/raw?src=secure&path=/secret.txt');
  check('Basic 认证下载', String(r.body).includes('top secret'));

  r = await call('/api/raw?src=cdn&path=/hello.txt');
  check('统一走后端代理，不再 302', r.res.status === 200 && !r.headers.get('location') && String(r.body).includes('Hello vhostea'));

  r = await call('/api/raw?src=autobig&path=/big.bin', { method: 'HEAD' });
  check('大文件仍由后端代理', r.res.status === 200 && !r.headers.get('location') && r.headers.get('content-length') === '2097152');

  r = await call('/api/list?src=r2&path=/');
  const r2names = (r.body.entries || []).map((item) => item.name);
  check('R2 目录列表', r.res.status === 200 && r2names.includes('hello.txt') && r2names.includes('docs'));
  check('R2 目录大小', r.body.entries.find((item) => item.name === 'big50.bin')?.size === 53477376);

  r = await call('/api/list?src=r2&path=/docs');
  check('R2 子目录', r.res.status === 200 && r.body.entries.some((item) => item.name === 'note.md'));

  r = await call('/api/raw?src=r2&path=/hello.txt');
  check('R2 文件代理读取', r.res.status === 200 && String(r.body).includes('Hello from R2'));

  r = await call('/api/raw?src=r2&path=/hello.txt', { headers: { range: 'bytes=0-3' } });
  check('R2 Range (206)', r.res.status === 206 && String(r.body) === 'Hell', String(r.res.status));
  check('R2 Content-Range', r.headers.get('content-range') === 'bytes 0-3/21');

  r = await call('/api/raw?src=r2&path=/hello.txt', { headers: { range: 'bytes=99999-' } });
  check('R2 越界 Range 返回 416', r.res.status === 416);

  r = await call('/api/raw?src=r2&path=/big50.bin', { method: 'HEAD' });
  check('R2 大文件仍由后端代理', r.res.status === 200 && !r.headers.get('location') && r.headers.get('content-length') === '53477376');

  r = await call('/api/raw?src=r2proxy&path=/big50.bin', { headers: { range: 'bytes=0-3' } });
  check('R2 无公开域名回退代理', r.res.status === 206 && String(r.body) === '\u0000\u0000\u0000\u0000');

  r = await call('/api/text?src=r2&path=/docs/note.md');
  check('R2 文本预览', r.res.status === 200 && r.body.text.includes('R2 笔记'));

  r = await call('/api/text?src=r2&path=/pic.png');
  check('R2 二进制拒绝文本预览', r.res.status === 415);

  r = await call('/api/text?src=local&path=/README.md');
  check('文本预览', r.res.status === 200 && r.body.text.includes('示例文件'));

  r = await call('/api/text?src=local&path=/pic.png');
  check('二进制拒绝文本预览', r.res.status === 415);

  r = await upload('/api/upload?src=local&path=/nope.txt', 'nope');
  check('只读源拒绝上传', r.res.status === 403);

  r = await call(`/api/raw?src=dav&path=${SMOKE_FILE}`);
  check('上传前文件不存在', r.res.status === 404);

  r = await upload(`/api/upload?src=dav&path=${SMOKE_FILE}`, 'smoke webdav write');
  check('WebDAV 上传文件', r.res.status === 200 && r.body.ok === true, String(r.res.status));

  r = await call(`/api/raw?src=dav&path=${SMOKE_FILE}`);
  check('WebDAV 上传后可读取', String(r.body).includes('smoke webdav write'));

  r = await call('/api/rename', { method: 'POST', body: JSON.stringify({ src: 'dav', from: SMOKE_FILE, to: SMOKE_RENAMED }) });
  check('WebDAV 重命名', r.res.status === 200 && r.body.ok === true, `${r.res.status} ${JSON.stringify(r.body)}`);

  r = await call(`/api/raw?src=dav&path=${SMOKE_RENAMED}`);
  check('重命名后内容保留', String(r.body).includes('smoke webdav write'));

  r = await call('/api/mkdir', { method: 'POST', body: JSON.stringify({ src: 'dav', path: SMOKE_DIR }) });
  check('WebDAV 新建文件夹', r.res.status === 200 && r.body.ok === true, `${r.res.status} ${JSON.stringify(r.body)}`);

  r = await call('/api/list?src=dav&path=/');
  check('新文件夹出现在列表', r.res.status === 200 && (r.body.entries || []).some((item) => item.name === SMOKE_DIR.slice(1) && item.dir));

  r = await call('/api/delete', { method: 'POST', body: JSON.stringify({ src: 'dav', path: SMOKE_RENAMED }) });
  check('WebDAV 删除文件', r.res.status === 200 && r.body.ok === true, `${r.res.status} ${JSON.stringify(r.body)}`);

  r = await call(`/api/raw?src=dav&path=${SMOKE_RENAMED}`);
  check('删除后文件消失', r.res.status === 404);

  r = await upload(`/api/upload?src=r2&path=${SMOKE_R2}`, 'smoke r2 write', 'text/plain; charset=utf-8');
  check('R2 上传文件', r.res.status === 200 && r.body.ok === true, String(r.res.status));

  r = await call(`/api/raw?src=r2&path=${SMOKE_R2}`);
  check('R2 上传后可读取', String(r.body).includes('smoke r2 write'));

  r = await call('/api/rename', { method: 'POST', body: JSON.stringify({ src: 'r2', from: SMOKE_R2, to: SMOKE_R2_RENAMED }) });
  check('R2 重命名', r.res.status === 200 && r.body.ok === true, `${r.res.status} ${JSON.stringify(r.body)}`);

  r = await call(`/api/raw?src=r2&path=${SMOKE_R2_RENAMED}`);
  check('R2 重命名后内容保留', String(r.body).includes('smoke r2 write'));

  r = await call('/api/delete', { method: 'POST', body: JSON.stringify({ src: 'r2', path: SMOKE_R2_RENAMED }) });
  check('R2 删除文件', r.res.status === 200 && r.body.ok === true, `${r.res.status} ${JSON.stringify(r.body)}`);

  r = await call(`/api/raw?src=r2&path=${SMOKE_R2_RENAMED}`);
  check('R2 删除后文件消失', r.res.status === 404);

  r = await call('/api/admin/sources');
  check('管理端读取配置', r.res.status === 200 && r.body.types.length === 5);

  r = await call('/api/admin/sources', { method: 'POST', noCsrf: true, body: JSON.stringify({ sources: [] }) });
  check('缺少 CSRF 头被拒绝', r.res.status === 403);

  r = await call('/api/admin/test', {
    method: 'POST',
    headers: { 'x-requested-with': 'vhostea' },
    body: JSON.stringify({ source: { name: '临时', type: 'autoindex', baseUrl: MOCK + '/files' }, path: '/' }),
  });
  check('管理端测试连接', r.res.status === 200 && r.body.ok === true && r.body.count >= 5);

  r = await call('/api/admin/test', {
    method: 'POST',
    headers: { 'x-requested-with': 'vhostea' },
    body: JSON.stringify({ source: { name: '坏地址', type: 'autoindex', baseUrl: MOCK + '/nothing' }, path: '/' }),
  });
  check('测试连接错误提示', r.body.ok === false && !!r.body.error);

  r = await call('/api/admin/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword: 'wrong-password', newPassword: 'new-password-123' }),
  });
  check('改密：当前密码错误被拒绝', r.res.status === 403, String(r.res.status));

  r = await call('/api/admin/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword: PASS, newPassword: 'short' }),
  });
  check('改密：弱密码被拒绝', r.res.status === 400, String(r.res.status));

  r = await call('/api/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'guest', password: 'guest' }),
  });
  check('不存在访客账号', r.res.status === 401, `${r.res.status}`);

  await call('/api/login', { method: 'POST', body: JSON.stringify({ username: USER, password: PASS }) });
  await call('/api/logout', { method: 'POST' });
  r = await call('/api/sources');
  check('退出后会话失效', r.res.status === 401);

  console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('测试异常：', err);
  process.exit(1);
});
