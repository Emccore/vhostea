// 本地测试用的「别的服务器」：模拟 nginx 目录索引 / nginx JSON / WebDAV / 自定义清单
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 9099);
import fs from 'node:fs';
import zlib from 'node:zlib';
const PNG = fs.readFileSync(new URL('./sample.png', import.meta.url));
const BIG = Buffer.alloc(2 * 1024 * 1024, 0x41);
const FILES = {
  '/files/hello.txt': Buffer.from('Hello vhostea 你好\n', 'utf8'),
  '/files/app.js': Buffer.from('console.log("this should download, not run");\n', 'utf8'),
  '/files/README.md': Buffer.from('# 示例文件\n\n这是用来测试预览的 Markdown。\n', 'utf8'),
  '/files/会议纪要 2026.pdf': Buffer.from('%PDF-1.4\n% mock pdf\n', 'utf8'),
  '/files/big.bin': BIG,
  '/files/pic.png': PNG,
  '/files/docs/report.csv': Buffer.from('name,value\na,1\nb,2\n', 'utf8'),
  '/files/docs/notes.txt': Buffer.from('notes\n', 'utf8'),
  '/secure/secret.txt': Buffer.from('top secret\n', 'utf8'),
  '/dav/notes.md': Buffer.from('# WebDAV 笔记\n', 'utf8'),
  '/manifest-files/index.html': Buffer.from('<h1>manifest</h1>\n', 'utf8'),
  '/manifest-files/assets/logo.txt': Buffer.from('logo\n', 'utf8'),
};

const DAV = new Map([
  ['/dav/', { dir: true, data: null, type: 'httpd/unix-directory' }],
  ['/dav/notes.md', { dir: false, data: Buffer.from('# WebDAV 笔记\n', 'utf8'), type: 'text/markdown; charset=utf-8' }],
  ['/dav/计划 2027.txt', { dir: false, data: Buffer.from('2027 年计划：继续折腾。\n', 'utf8'), type: 'text/plain; charset=utf-8' }],
  ['/dav/sub/', { dir: true, data: null, type: 'httpd/unix-directory' }],
]);

function davChildren(prefix) {
  const result = [];
  for (const [key, value] of DAV) {
    if (key === prefix || !key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    const name = value.dir ? rest.replace(/\/$/, '') : rest;
    if (!name || name.includes('/')) continue;
    result.push({ name, ...value });
  }
  return result.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, 'zh-Hans-CN'));
}

function davHref(prefix, item) {
  return prefix + encodeURIComponent(item.name) + (item.dir ? '/' : '');
}

function propfindResponse(base) {
  const item = (href, isDir, size, type) => `<d:response>
  <d:href>${href}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype>${isDir ? '<d:collection/>' : ''}</d:resourcetype>
    ${isDir ? '' : `<d:getcontentlength>${size}</d:getcontentlength>`}
    <d:getlastmodified>Fri, 27 Nov 2026 08:30:00 GMT</d:getlastmodified>
    <d:getcontenttype>${type}</d:getcontenttype>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
</d:response>`;
  const children = davChildren(base).map((child) => item(davHref(base, child), child.dir, child.dir ? 0 : child.data.length, child.type));
  return `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
${item(base, true, 0, 'httpd/unix-directory')}
${children.join('\n')}
</d:multistatus>`;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function nginxIndex(dir, items) {
  const rows = items
    .map((item) => {
      const href = item.name + (item.dir ? '/' : '');
      const size = item.dir ? '-' : String(item.size);
      return `<tr><td class="link"><a href="${encodeURIComponent(item.name)}${item.dir ? '/' : ''}" title="${href}">${href}</a></td><td class="size">${size}</td><td class="date">${item.date}</td></tr>`;
    })
    .join('\n');
  return `<!doctype html><html><head><title>Index of ${dir}</title></head><body>
<h1>Index of ${dir}</h1><hr><pre><a href="../">../</a></pre>
<table>
<tr><th>Name</th><th>Size</th><th>Date</th></tr>
<tr><td class="link"><a href="../">../</a></td><td class="size">-</td><td class="date">-</td></tr>
${rows}
</table><hr></body></html>`;
}

function sendBuffer(req, res, buffer, type = 'application/octet-stream') {
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : buffer.length - 1;
      if (start >= buffer.length) {
        res.writeHead(416, { 'content-range': `bytes */${buffer.length}` });
        res.end();
        return;
      }
      const slice = buffer.subarray(start, Math.min(end, buffer.length - 1) + 1);
      res.writeHead(206, {
        'content-type': type,
        'content-length': slice.length,
        'content-range': `bytes ${start}-${start + slice.length - 1}/${buffer.length}`,
        'accept-ranges': 'bytes',
      });
      res.end(slice);
      return;
    }
  }
  res.writeHead(200, { 'content-type': type, 'content-length': buffer.length, 'accept-ranges': 'bytes' });
  res.end(buffer);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end('bad path');
    return;
  }

  // 模拟 nginx 目录索引
  if (path === '/files' || path === '/files/') {
    const html = nginxIndex('/files/', [
      { name: 'docs', dir: true, date: '27-Nov-2026 09:00' },
      { name: 'hello.txt', size: 24, date: '27-Nov-2026 09:10' },
      { name: 'README.md', size: 52, date: '27-Nov-2026 09:11' },
      { name: 'app.js', size: 45, date: '20-Nov-2026 18:00' },
      { name: 'big.bin', size: BIG.length, date: '27-Nov-2026 07:00' },
      { name: 'pic.png', size: PNG.length, date: '26-Nov-2026 12:00' },
      { name: '会议纪要 2026.pdf', size: 20, date: '25-Nov-2026 12:00' },
    ]);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  if (path === '/files/docs/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      nginxIndex('/files/docs/', [
        { name: 'notes.txt', size: 6, date: '24-Nov-2026 10:00' },
        { name: 'report.csv', size: 20, date: '24-Nov-2026 10:01' },
      ]),
    );
    return;
  }

  // 模拟 nginx autoindex_format json
  if (path === '/json-files/' || path === '/json-files') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify([
        { name: 'docs', type: 'directory', mtime: '2026-11-27T09:00:00Z' },
        { name: 'hello.txt', type: 'file', size: 26, mtime: '2026-11-27T09:10:00Z' },
        { name: 'big.bin', type: 'file', size: BIG.length, mtime: '2026-11-27T07:00:00Z' },
      ]),
    );
    return;
  }

  // 模拟可写 WebDAV
  if (path === '/dav' || path.startsWith('/dav/')) {
    const key = path === '/dav' ? '/dav/' : path;
    if (req.method === 'PROPFIND') {
      if (!DAV.has(key)) {
        res.writeHead(404).end('not found');
        return;
      }
      const base = key.endsWith('/') ? key : key + '/';
      res.writeHead(207, { 'content-type': 'application/xml; charset=utf-8' });
      res.end(propfindResponse(base));
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const item = DAV.get(key);
      if (!item || item.dir) {
        res.writeHead(404).end('not found');
        return;
      }
      sendBuffer(req, res, item.data, item.type);
      return;
    }
    if (req.method === 'PUT') {
      readBody(req).then((body) => {
        DAV.set(key, { dir: false, data: body, type: req.headers['content-type'] || 'application/octet-stream' });
        res.writeHead(201).end('created');
      });
      return;
    }
    if (req.method === 'MKCOL') {
      if (DAV.has(key.endsWith('/') ? key : key + '/')) {
        res.writeHead(405).end('exists');
        return;
      }
      DAV.set(key.endsWith('/') ? key : key + '/', { dir: true, data: null, type: 'httpd/unix-directory' });
      res.writeHead(201).end('created');
      return;
    }
    if (req.method === 'DELETE') {
      if (!DAV.has(key)) {
        res.writeHead(404).end('not found');
        return;
      }
      if (DAV.get(key).dir) {
        for (const existing of [...DAV.keys()]) {
          if (existing.startsWith(key)) DAV.delete(existing);
        }
      } else {
        DAV.delete(key);
      }
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'MOVE') {
      const destination = req.headers.destination || '';
      let destPath;
      try {
        destPath = decodeURIComponent(new URL(destination, `http://${req.headers.host}`).pathname);
      } catch {
        res.writeHead(400).end('bad destination');
        return;
      }
      const item = DAV.get(key);
      if (!item) {
        res.writeHead(404).end('not found');
        return;
      }
      if (DAV.has(destPath)) {
        res.writeHead(412).end('exists');
        return;
      }
      DAV.delete(key);
      DAV.set(destPath, item);
      res.writeHead(201).end('moved');
      return;
    }
    res.writeHead(405).end('method not allowed');
    return;
  }

  // 模拟自定义 JSON 清单
  if (path === '/manifest') {
    const target = url.searchParams.get('path') || '/';
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    if (target === '/') {
      res.end(
        JSON.stringify({
          items: [
            { name: 'assets', type: 'dir', mtime: '2026-11-20T10:00:00Z' },
            { name: 'index.html', type: 'file', size: 18, mtime: '2026-11-20T10:01:00Z', url: '/manifest-files/index.html' },
          ],
        }),
      );
      return;
    }
    if (target === '/assets') {
      res.end(
        JSON.stringify({
          items: [{ name: 'logo.txt', type: 'file', size: 5, mtime: '2026-11-20T10:02:00Z', url: '/manifest-files/assets/logo.txt' }],
        }),
      );
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
    return;
  }

  // 需要 Basic 认证的目录
  if (path === '/secure/' || path === '/secure') {
    const expected = 'Basic ' + Buffer.from('reader:secret').toString('base64');
    if (req.headers.authorization !== expected) {
      res.writeHead(401, { 'www-authenticate': 'Basic realm="secure"' });
      res.end('auth required');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(nginxIndex('/secure/', [{ name: 'secret.txt', size: 11, date: '27-Nov-2026 09:00' }]));
    return;
  }

  // 永远 gzip 的文本，用于验证 Workers 是否自动解压
  if (path === '/files/gzip.txt') {
    const body = zlib.gzipSync(Buffer.from('gzip payload 压缩内容\n', 'utf8'));
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-encoding': 'gzip', 'content-length': body.length });
    res.end(body);
    return;
  }

  // 静态文件（含 Range）
  if (FILES[path]) {
    const type = path.endsWith('.txt') || path.endsWith('.md') || path.endsWith('.csv')
      ? 'text/plain; charset=utf-8'
      : path.endsWith('.html')
        ? 'text/html; charset=utf-8'
        : path.endsWith('.png')
          ? 'image/png'
          : path.endsWith('.js')
            ? 'text/javascript'
            : path.endsWith('.pdf')
              ? 'application/pdf'
              : 'application/octet-stream';
    sendBuffer(req, res, FILES[path], type);
    return;
  }

  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock origin listening on http://127.0.0.1:${PORT}`);
});
