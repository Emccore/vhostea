// 文件下载 / 预览代理：所有内容统一由后端代理，绝不向浏览器暴露源站地址、端口或 302 直连地址
import { HttpError } from './http.js';
import { applyUpstreamAuth, getBucket, resolveFileUrl, r2Key } from './sources.js';

const MIME = {
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  log: 'text/plain; charset=utf-8',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  pdf: 'application/pdf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  apk: 'application/vnd.android.package-archive',
  epub: 'application/epub+zip',
};

// 可执行 / 可携带脚本的类型：一律强制下载，避免在站点同源下渲染
const UNSAFE = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/xml|text\/xml|application\/javascript|text\/javascript|application\/x-javascript)/i;

export function guessMime(path) {
  const name = String(path).split('/').pop() || '';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return MIME[ext] || 'application/octet-stream';
}

function encodeRFC5987(value) {
  return encodeURIComponent(value).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function asciiFallback(name) {
  return name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
}

function fileDisposition(path, mime, download) {
  const unsafe = UNSAFE.test(mime);
  const forceAttach = !!download || unsafe;
  const name = path.split('/').pop() || 'download';
  return {
    unsafe,
    value: `${forceAttach ? 'attachment' : 'inline'}; filename="${asciiFallback(name)}"; filename*=UTF-8''${encodeRFC5987(name)}`,
  };
}

function applySafetyHeaders(headers, mime) {
  headers.set('cache-control', 'private, max-age=0, must-revalidate');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'no-referrer');
  if (UNSAFE.test(mime)) headers.set('content-security-policy', "sandbox; default-src 'none'");
  return headers;
}

/* ---------------- 入口 ---------------- */

export async function proxyFile({ request, env, source, path, download }) {
  if (source.type === 'r2') return r2File({ request, env, source, path, download });
  return httpFile({ request, source, path, download });
}

/* ---------------- HTTP 源 ---------------- */

async function httpFile({ request, source, path, download }) {
  const target = await resolveFileUrl(source, path);
  const headers = applyUpstreamAuth(source, new Headers());
  const range = request.headers.get('range');
  if (range) headers.set('range', range);

  let upstream;
  try {
    upstream = await fetch(target, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers, redirect: 'follow' });
  } catch (err) {
    throw new HttpError(502, `无法读取文件源：${(err && err.message) || '网络错误'}`);
  }

  if (upstream.status === 416) {
    return new Response(null, {
      status: 416,
      headers: {
        'content-range': upstream.headers.get('content-range') || 'bytes */*',
        'cache-control': 'no-store',
        'accept-ranges': 'bytes',
      },
    });
  }

  if (upstream.status >= 400) {
    throw new HttpError(upstream.status === 404 ? 404 : 502, upstream.status === 404 ? '文件不存在' : `文件源返回 ${upstream.status}`);
  }

  const rawType = upstream.headers.get('content-type') || guessMime(path);
  const mime = rawType.split(';')[0].trim().toLowerCase();
  const disposition = fileDisposition(path, mime, download);

  const out = new Headers();
  out.set('content-type', disposition.unsafe ? 'application/octet-stream' : rawType);
  for (const header of ['content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'content-language']) {
    const value = upstream.headers.get(header);
    if (value) out.set(header, value);
  }
  out.set('content-disposition', disposition.value);
  applySafetyHeaders(out, mime);

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out,
  });
}

/* ---------------- R2 源 ---------------- */

async function r2File({ request, env, source, path, download }) {
  const bucket = getBucket(env, source);
  const key = r2Key(source, path);

  const head = await bucket.head(key);
  if (!head) throw new HttpError(404, '文件不存在');

  const rangeHeader = request.headers.get('range');
  const range = rangeHeader ? parseRange(rangeHeader, head.size) : null;
  if (range === 'invalid') {
    return new Response(null, {
      status: 416,
      headers: { 'content-range': `bytes */${head.size}`, 'cache-control': 'no-store', 'accept-ranges': 'bytes' },
    });
  }

  if (request.method === 'HEAD') {
    return new Response(null, {
      status: range ? 206 : 200,
      headers: r2Headers({ path, object: head, range, download }),
    });
  }

  const object = range
    ? await bucket.get(key, { range: { offset: range.start, length: range.length } })
    : await bucket.get(key);
  if (!object) throw new HttpError(404, '文件不存在');

  return new Response(object.body, { status: range ? 206 : 200, headers: r2Headers({ path, object, range, download }) });
}

function r2Headers({ path, object, range, download }) {
  const rawType = (object.httpMetadata && object.httpMetadata.contentType) || guessMime(path);
  const mime = rawType.split(';')[0].trim().toLowerCase();
  const disposition = fileDisposition(path, mime, download);

  const headers = new Headers();
  headers.set('content-type', disposition.unsafe ? 'application/octet-stream' : rawType);
  headers.set('content-length', String(range ? range.length : object.size));
  headers.set('accept-ranges', 'bytes');
  if (range) headers.set('content-range', `bytes ${range.start}-${range.end}/${object.size}`);
  if (object.httpEtag) headers.set('etag', object.httpEtag);
  if (object.uploaded) headers.set('last-modified', new Date(object.uploaded).toUTCString());
  headers.set('content-disposition', disposition.value);
  applySafetyHeaders(headers, mime);
  return headers;
}

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(value).trim());
  if (!match) return 'invalid';
  if (match[1] === '' && match[2] === '') return 'invalid';

  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return 'invalid';
  return { start, end, length: end - start + 1 };
}

/* ---------------- 文本预览 ---------------- */

export async function readTextPreview({ env, source, path, maxBytes = 262144 }) {
  if (source.type === 'r2') return readTextPreviewR2({ env, source, path, maxBytes });

  const target = await resolveFileUrl(source, path);
  const headers = applyUpstreamAuth(source, new Headers());
  headers.set('range', `bytes=0-${maxBytes - 1}`);

  let upstream;
  try {
    upstream = await fetch(target, { headers, redirect: 'follow' });
  } catch (err) {
    throw new HttpError(502, `无法读取文件源：${(err && err.message) || '网络错误'}`);
  }
  if (!upstream.ok && upstream.status !== 206) {
    throw new HttpError(upstream.status === 404 ? 404 : 502, `文件源返回 ${upstream.status}`);
  }

  const buffer = await readLimited(upstream.body, maxBytes);
  assertText(buffer);
  const contentRange = upstream.headers.get('content-range') || '';
  const totalSize = Number((/\/(\d+)$/.exec(contentRange) || [])[1]);
  return finishText(buffer, maxBytes, Number.isFinite(totalSize) ? totalSize : buffer.length);
}

async function readTextPreviewR2({ env, source, path, maxBytes }) {
  const bucket = getBucket(env, source);
  const key = r2Key(source, path);
  const head = await bucket.head(key);
  if (!head) throw new HttpError(404, '文件不存在');
  if (head.size === 0) return { text: '', truncated: false, size: 0 };

  const object = await bucket.get(key, { range: { offset: 0, length: Math.min(maxBytes, head.size) } });
  if (!object) throw new HttpError(404, '文件不存在');
  const buffer = await readLimited(object.body, maxBytes);
  assertText(buffer);
  return finishText(buffer, maxBytes, head.size);
}

async function readLimited(stream, maxBytes) {
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    const remain = maxBytes - total;
    const slice = value.byteLength > remain ? value.subarray(0, remain) : value;
    chunks.push(slice);
    total += slice.byteLength;
    if (total >= maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      break;
    }
  }
  const buffer = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buffer;
}

function assertText(buffer) {
  const head = buffer.subarray(0, Math.min(buffer.length, 4096));
  for (const byte of head) {
    if (byte === 0) throw new HttpError(415, '该文件是二进制内容，无法文本预览');
  }
}

function finishText(buffer, maxBytes, totalSize) {
  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(buffer),
    truncated: buffer.length >= maxBytes || totalSize > buffer.length,
    size: totalSize,
  };
}
