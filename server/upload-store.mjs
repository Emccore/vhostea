// 断点续传临时存储：把已上传的分块落到本地临时文件，断线/刷新后按 offset 继续
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const INDEX_FILE = 'index.json';
const ID_RE = /^[a-f0-9-]{16,64}$/;

export async function createUploadStore({ dir, chunkSize, maxBytes }) {
  await fs.mkdir(dir, { recursive: true });

  const indexPath = path.join(dir, INDEX_FILE);
  let index = {};
  try {
    const stored = JSON.parse(await fs.readFile(indexPath, 'utf8'));
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) index = stored;
  } catch {
    index = {};
  }

  let persistChain = Promise.resolve();
  function persist() {
    persistChain = persistChain
      .then(async () => {
        const tmp = `${indexPath}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(index));
        await fs.rename(tmp, indexPath);
      })
      .catch((err) => console.error('保存上传索引失败', err));
    return persistChain;
  }

  const metaPath = (id) => path.join(dir, `${id}.json`);
  const partPath = (id) => path.join(dir, `${id}.part`);

  function fingerprint({ src, path: target, size, mtime }) {
    return crypto.createHash('sha256').update(`${src}\0${target}\0${size}\0${mtime || 0}`).digest('hex');
  }

  async function readMeta(id) {
    if (!ID_RE.test(String(id || ''))) return null;
    try {
      return JSON.parse(await fs.readFile(metaPath(id), 'utf8'));
    } catch {
      return null;
    }
  }

  async function partSize(id) {
    try {
      return (await fs.stat(partPath(id))).size;
    } catch {
      return -1;
    }
  }

  async function init(input) {
    const size = Number(input.size);
    if (!Number.isFinite(size) || size < 0) throw new Error('文件大小不合法');
    if (size > maxBytes) {
      const limit = maxBytes >= 1024 ** 3 ? `${Math.round(maxBytes / 1024 ** 3)}GB` : `${Math.round(maxBytes / 1024 / 1024)}MB`;
      throw new Error(`文件超过上传上限（${limit}）`);
    }

    const src = String(input.src || '');
    const target = String(input.path || '');
    if (!src || !target || target === '/') throw new Error('缺少文件源或路径');

    const fp = fingerprint({ src, path: target, size, mtime: input.mtime });
    let id = index[fp];
    let meta = id ? await readMeta(id) : null;

    if (!meta || meta.size !== size || meta.src !== src || meta.path !== target) {
      id = crypto.randomUUID();
      meta = {
        id,
        src,
        path: target,
        size,
        mtime: Number(input.mtime) || 0,
        name: String(input.name || '').slice(0, 200),
        createdAt: Date.now(),
      };
      index[fp] = id;
      await fs.writeFile(metaPath(id), JSON.stringify(meta));
      await fs.writeFile(partPath(id), Buffer.alloc(0));
      await persist();
    }

    let offset = await partSize(id);
    if (offset < 0) {
      await fs.writeFile(partPath(id), Buffer.alloc(0));
      offset = 0;
    }
    if (offset > size) {
      await fs.truncate(partPath(id), 0);
      offset = 0;
    }

    return { id, offset, size, chunkSize, maxBytes };
  }

  async function status(id) {
    const meta = await readMeta(id);
    if (!meta) return null;
    let offset = await partSize(id);
    if (offset < 0) offset = 0;
    if (offset > meta.size) offset = meta.size;
    return { id, offset, size: meta.size, chunkSize, maxBytes };
  }

  async function append(id, offset, buffer) {
    const meta = await readMeta(id);
    if (!meta) return { missing: true };
    const current = await partSize(id);
    if (current < 0 || current > meta.size) return { missing: true };
    if (Number(offset) !== current) return { conflict: true, offset: current };
    if (current + buffer.length > meta.size) throw new Error('分块超出文件大小');
    await fs.appendFile(partPath(id), buffer);
    return { offset: current + buffer.length };
  }

  async function finish(id) {
    const meta = await readMeta(id);
    if (!meta) throw new Error('上传会话不存在或已过期');
    const size = await partSize(id);
    if (size !== meta.size) throw new Error(`文件尚未上传完整（${Math.max(size, 0)}/${meta.size}）`);
    return { meta, partPath: partPath(id) };
  }

  async function remove(id) {
    const meta = await readMeta(id);
    if (meta) {
      for (const [fp, value] of Object.entries(index)) {
        if (value === id) delete index[fp];
      }
      await persist();
    }
    await fs.rm(partPath(id), { force: true });
    await fs.rm(metaPath(id), { force: true });
  }

  // 清理超过 24 小时未完成的上传
  async function gc(maxAgeMs = 24 * 60 * 60 * 1000) {
    let files = [];
    try {
      files = await fs.readdir(dir);
    } catch {
      return;
    }
    const now = Date.now();
    for (const file of files) {
      if (!file.endsWith('.json') || file === INDEX_FILE) continue;
      try {
        const meta = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
        if (now - (Number(meta.createdAt) || 0) > maxAgeMs) await remove(meta.id);
      } catch {
        /* 忽略损坏的会话文件 */
      }
    }
  }

  return { init, status, append, finish, remove, gc, chunkSize, maxBytes };
}
