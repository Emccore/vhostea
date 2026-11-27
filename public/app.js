/* vhostea 前端：原生 JS，无构建依赖 */
(() => {
  'use strict';

  /* ---------------- 常量 ---------------- */

  const IMAGE = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico', 'heic'];
  const VIDEO = ['mp4', 'webm', 'mov', 'm4v', 'mkv'];
  const AUDIO = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'];
  const TEXT = ['txt', 'md', 'markdown', 'log', 'csv', 'json', 'xml', 'yml', 'yaml', 'toml', 'ini', 'conf', 'env', 'srt', 'vtt'];
  const CODE = ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'html', 'htm', 'css', 'scss', 'less', 'py', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'hpp', 'sh', 'bash', 'ps1', 'php', 'rb', 'swift', 'kt', 'sql', 'lua'];
  const ARCHIVE = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'apk', 'dmg', 'iso', 'exe', 'msi'];

  const ICONS = {
    folder:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 7.6A1.6 1.6 0 0 1 4.6 6h4.2l1.9 1.9h8.7A1.6 1.6 0 0 1 21 9.5v8.1a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 17.6z"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    image:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4.5 17l4.2-4.2a2 2 0 0 1 2.8 0L20 20"/></svg>',
    video:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="3" y="5.5" width="13" height="13" rx="2"/><path d="M16 10.5l5-2.8v8.6l-5-2.8z"/></svg>',
    audio:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M9 17V6.5l10-2v10"/><circle cx="6.6" cy="17.4" r="2.6"/><circle cx="16.6" cy="15.4" r="2.6"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 16.5h4"/></svg>',
    archive:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M12 4v3M12 9v2M12 13v2M12 17v1"/></svg>',
    code: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/></svg>',
    text: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 5h12M6 9.5h12M6 14h12M6 18.5h7"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    download:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M12 4v11M7.5 11.5L12 16l4.5-4.5"/><path d="M5 19h14"/></svg>',
    grid: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/></svg>',
    list: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>',
    close:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    box: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2z"/><path d="M4 7.2l8 4.2 8-4.2M12 11.4V21"/></svg>',
  };

  /* ---------------- 状态 ---------------- */

  const state = {
    user: null,
    role: 'admin',
    canWrite: false,
    sourceWritable: false,
    sourceCanMkdir: false,
    sources: [],
    storage: false,
    sourceId: null,
    path: '/',
    entries: [],
    query: '',
    view: localStorage.getItem('vh_view') === 'grid' ? 'grid' : 'list',
    sort: { key: 'name', dir: 1 },
    reqId: 0,
    loading: false,
    adminDraft: [],
    adminTypes: [],
    adminStorage: false,
    passwordMin: 10,
    caps: { resumableUpload: false, chunkSize: 4 * 1024 * 1024, maxUploadBytes: 95 * 1024 * 1024 },
  };

  let pendingReload = false;

  const $ = (id) => document.getElementById(id);
  const el = {
    loginView: $('login-view'),
    appView: $('app-view'),
    loginForm: $('login-form'),
    loginError: $('login-error'),
    loginSubmit: $('login-submit'),
    loginBtn: $('login-btn'),
    loginBack: $('login-back'),
    sourceList: $('source-list'),
    storageHint: $('storage-hint'),
    breadcrumb: $('breadcrumb'),
    search: $('search-input'),
    viewBtn: $('view-btn'),
    refreshBtn: $('refresh-btn'),
    adminBtn: $('admin-btn'),
    passwordBtn: $('password-btn'),
    logoutBtn: $('logout-btn'),
    uploadBtn: $('upload-btn'),
    mkdirBtn: $('mkdir-btn'),
    uploadInput: $('upload-input'),
    userChip: $('user-chip'),
    fileArea: $('file-area'),
    dirMeta: $('dir-meta'),
    modalRoot: $('modal-root'),
    toast: $('toast'),
  };

  /* ---------------- 工具函数 ---------------- */

  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const extOf = (name) => {
    const idx = String(name).lastIndexOf('.');
    return idx > 0 ? String(name).slice(idx + 1).toLowerCase() : '';
  };

  function kindOf(name) {
    const ext = extOf(name);
    if (IMAGE.includes(ext)) return 'image';
    if (VIDEO.includes(ext)) return 'video';
    if (AUDIO.includes(ext)) return 'audio';
    if (ext === 'pdf') return 'pdf';
    if (ARCHIVE.includes(ext)) return 'archive';
    if (CODE.includes(ext)) return 'code';
    if (TEXT.includes(ext)) return 'text';
    return 'file';
  }

  function fmtSize(bytes) {
    if (bytes == null || !Number.isFinite(Number(bytes))) return '—';
    const value = Number(bytes);
    if (value < 1024) return `${value} B`;
    const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
    let size = value / 1024;
    let idx = 0;
    while (size >= 1024 && idx < units.length - 1) {
      size /= 1024;
      idx++;
    }
    return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[idx]}`;
  }

  function fmtDate(ms) {
    if (!ms) return '—';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '—';
    const pad = (n) => String(n).padStart(2, '0');
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    const date = sameYear ? `${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toast(message, type = 'info') {
    el.toast.textContent = message;
    el.toast.className = `toast ${type === 'error' ? 'error' : ''}`;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.toast.classList.add('hidden'), 3200);
  }

  function setMeta(text) {
    el.dirMeta.textContent = text;
  }

  /* ---------------- API ---------------- */

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // 离线时挂起，等浏览器重新联网后再继续
  function waitForOnline(timeout = 60000) {
    if (navigator.onLine !== false) return Promise.resolve();
    return new Promise((resolve) => {
      let timer;
      const done = () => {
        clearTimeout(timer);
        window.removeEventListener('online', done);
        resolve();
      };
      timer = setTimeout(done, timeout);
      window.addEventListener('online', done);
    });
  }

  async function api(path, options = {}) {
    const { redirectOn401 = true, retries, ...rest } = options;
    const method = String(rest.method || 'GET').toUpperCase();
    const maxRetries = Number.isFinite(retries) ? retries : method === 'GET' || method === 'HEAD' ? 2 : 0;
    const headers = { 'x-requested-with': 'vhostea', ...(rest.body ? { 'content-type': 'application/json' } : {}), ...(rest.headers || {}) };

    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch(`/api${path}`, { ...rest, method, headers, credentials: 'same-origin' });
      } catch {
        if (attempt >= maxRetries) {
          const failure = new Error('网络连接中断，请检查网络后重试');
          failure.network = true;
          throw failure;
        }
        toast('网络连接中断，正在自动重连…', 'error');
        await waitForOnline();
        await sleep(Math.min(400 * 2 ** attempt, 4000));
        continue;
      }

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (res.status === 401 && redirectOn401) showLogin('登录状态已失效，请重新登录');
      if (!res.ok) {
        const error = new Error((data && data.error) || `请求失败（${res.status}）`);
        error.status = res.status;
        throw error;
      }
      return data || {};
    }
  }

  async function loadCapabilities() {
    try {
      const data = await api('/capabilities', { retries: 1 });
      const chunk = Number(data.chunkSize);
      const max = Number(data.maxUploadBytes);
      state.caps = {
        resumableUpload: !!data.resumableUpload,
        chunkSize: Number.isFinite(chunk) && chunk >= 256 * 1024 ? Math.min(chunk, 32 * 1024 * 1024) : 4 * 1024 * 1024,
        maxUploadBytes: Number.isFinite(max) && max > 0 ? max : 95 * 1024 * 1024,
      };
    } catch {
      state.caps = { resumableUpload: false, chunkSize: 4 * 1024 * 1024, maxUploadBytes: 95 * 1024 * 1024 };
    }
  }

  /* ---------------- 登录 / 启动 ---------------- */

  function showLogin(message = '') {
    if (el.modalRoot.firstElementChild) closeModal();
    el.appView.classList.add('hidden');
    el.loginView.classList.remove('hidden');
    el.loginError.textContent = message;
    setTimeout(() => {
      const input = el.loginForm.querySelector('input[name="username"]');
      if (input && !input.value) input.focus();
    }, 30);
  }

  function showApp() {
    el.loginView.classList.add('hidden');
    el.appView.classList.remove('hidden');
  }

  function setLoginError(message) {
    el.loginError.textContent = message || '';
  }

  el.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(el.loginForm);
    setLoginError('');
    el.loginSubmit.disabled = true;
    el.loginSubmit.textContent = '登录中…';
    try {
      await api('/login', {
        method: 'POST',
        redirectOn401: false,
        body: JSON.stringify({ username: form.get('username') || '', password: form.get('password') || '' }),
      });
      el.loginForm.reset();
      await startApp();
    } catch (error) {
      setLoginError(error.message);
    } finally {
      el.loginSubmit.disabled = false;
      el.loginSubmit.textContent = '登录';
    }
  });

  async function startApp() {
    try {
      const me = await api('/me');
      state.user = me.authenticated ? me.username : null;
      state.role = me.authenticated ? 'admin' : null;
      state.canWrite = !!(me.authenticated && me.canWrite);
      state.passwordMin = Number(me.passwordMinLength) || 10;
      el.userChip.textContent = state.user ? `@${state.user}` : '';
      el.adminBtn.hidden = !state.canWrite;
      el.passwordBtn.hidden = !state.canWrite;
      el.logoutBtn.hidden = !me.authenticated;
      el.loginBtn.hidden = !!me.authenticated;
      await loadCapabilities();
      const data = await api('/sources');
      state.sources = data.sources || [];
      state.storage = !!data.storage;
      showApp();
      renderSources();
      renderStorageHint();
      if (!state.sources.length) {
        renderNoSources();
        return;
      }
      await loadFromHash();
    } catch (error) {
      if (error.status === 401) {
        showLogin(error.message);
        return;
      }
      showApp();
      toast(error.message, 'error');
    }
  }

  el.loginBtn.addEventListener('click', () => showLogin());
  el.loginBack.addEventListener('click', () => showApp());

  el.logoutBtn.addEventListener('click', async () => {
    try {
      await api('/logout', { method: 'POST' });
    } catch {
      /* 忽略 */
    }
    state.user = null;
    state.canWrite = false;
    state.adminDraft = [];
    await startApp();
  });

  /* ---------------- 路由 ---------------- */

  function parseHash() {
    const raw = location.hash.replace(/^#/, '');
    const parts = raw.split('/').filter(Boolean);
    if (parts[0] === 's' && parts[1]) {
      try {
        return { src: decodeURIComponent(parts[1]), path: '/' + parts.slice(2).map(decodeURIComponent).join('/') };
      } catch {
        return { src: decodeURIComponent(parts[1]), path: '/' };
      }
    }
    return { src: null, path: '/' };
  }

  function encodeHashPath(path) {
    return path
      .split('/')
      .filter(Boolean)
      .map(encodeURIComponent)
      .map((seg) => '/' + seg)
      .join('');
  }

  function hashFor(sourceId, path) {
    return `#/s/${encodeURIComponent(sourceId)}${encodeHashPath(path)}`;
  }

  function navigate(path, replace = false) {
    if (!state.sourceId) return;
    const hash = hashFor(state.sourceId, path);
    if (location.hash === hash) {
      loadDir(state.sourceId, path);
      return;
    }
    if (replace) history.replaceState(null, '', hash);
    else location.hash = hash;
  }

  async function loadFromHash() {
    const route = parseHash();
    let sourceId = route.src;
    if (!sourceId || !state.sources.some((item) => item.id === sourceId)) {
      sourceId = state.sources[0].id;
      history.replaceState(null, '', hashFor(sourceId, route.path || '/'));
    }
    await loadDir(sourceId, route.path || '/');
  }

  window.addEventListener('hashchange', () => {
    if (state.sources.length) loadFromHash();
  });

  /* ---------------- 目录加载 ---------------- */

  async function loadDir(sourceId, path) {
    const requestId = ++state.reqId;
    state.loading = true;
    const source = state.sources.find((item) => item.id === sourceId);
    if (!source) return;

    state.sourceId = sourceId;
    state.path = path;
    state.sourceWritable = !!source.writable;
    state.sourceCanMkdir = !!source.canMkdir;
    renderToolbar();
    renderSources();
    renderBreadcrumb(source, path);
    renderSkeleton();
    setMeta('正在加载…');

    try {
      const data = await api(`/list?src=${encodeURIComponent(sourceId)}&path=${encodeURIComponent(path)}`);
      if (requestId !== state.reqId) return;
      pendingReload = false;
      state.path = data.path;
      state.entries = data.entries || [];
      state.sourceWritable = !!(data.source && data.source.writable);
      state.sourceCanMkdir = !!(data.source && data.source.canMkdir);
      renderToolbar();
      state.query = '';
      el.search.value = '';
      renderBreadcrumb(data.source || source, data.path);
      renderFiles();
      const label = data.path === '/' ? (data.source || source).name : data.path.split('/').pop();
      document.title = `${label} · vHOSTea`;
    } catch (error) {
      if (requestId !== state.reqId) return;
      state.entries = [];
      pendingReload = !!error.network;
      renderError(error.message);
      setMeta('加载失败');
    } finally {
      if (requestId === state.reqId) state.loading = false;
    }
  }

  /* ---------------- 侧边栏 ---------------- */

  function renderSources() {
    el.sourceList.innerHTML = state.sources
      .map((source) => {
        const active = source.id === state.sourceId;
        const note = source.note || '';
        return `<button class="source-item ${active ? 'active' : ''}" data-source="${esc(source.id)}" title="${esc(source.note || source.name)}">
          <span class="source-icon">${ICONS.folder}</span>
          <span class="source-meta">
            <span class="source-name">${esc(source.name)}</span>
            <span class="source-note">${esc(note)}</span>
          </span>
        </button>`;
      })
      .join('');
  }

  function renderToolbar() {
    const canManage = state.canWrite && state.sourceWritable;
    el.uploadBtn.hidden = !canManage;
    el.mkdirBtn.hidden = !(state.canWrite && state.sourceCanMkdir);
  }

  function renderStorageHint() {
    if (!state.canWrite) {
      el.storageHint.textContent = state.user
        ? '当前账号没有写权限，只可浏览、预览和下载。'
        : '访客模式：可浏览、预览和下载；管理员登录后可上传和管理文件。';
      return;
    }
    el.storageHint.textContent = state.storage
      ? '文件源配置已存入 KV，可在右上角直接增删改。'
      : '当前使用环境变量 FILE_SOURCES；绑定 KV 后可在页面内编辑文件源。';
  }

  /* ---------------- 面包屑 ---------------- */

  function renderBreadcrumb(source, path) {
    const parts = String(path || '/').split('/').filter(Boolean);
    const items = [`<span class="crumb ${parts.length ? '' : 'current'}" data-path="/">${esc(source.name)}</span>`];
    let walked = '';
    parts.forEach((part, index) => {
      walked += '/' + part;
      const isLast = index === parts.length - 1;
      items.push('<span class="crumb-sep">/</span>');
      items.push(`<span class="crumb ${isLast ? 'current' : ''}" data-path="${esc(walked)}">${esc(part)}</span>`);
    });
    el.breadcrumb.innerHTML = items.join('');
  }

  /* ---------------- 文件渲染 ---------------- */

  function sortedEntries() {
    const query = state.query.trim().toLowerCase();
    const list = state.entries.filter((entry) => !query || entry.name.toLowerCase().includes(query));
    const { key, dir } = state.sort;
    list.sort((a, b) => {
      if (a.dir !== b.dir) return a.dir ? -1 : 1;
      let result = 0;
      if (key === 'size') result = (a.size || 0) - (b.size || 0);
      else if (key === 'mtime') result = (a.mtime || 0) - (b.mtime || 0);
      else result = a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' });
      return result * dir;
    });
    return list;
  }

  function sortArrow(key) {
    if (state.sort.key !== key) return '';
    return `<span class="sort-arrow">${state.sort.dir > 0 ? '↑' : '↓'}</span>`;
  }

  function fileRow(entry) {
    const kind = entry.dir ? 'dir' : kindOf(entry.name);
    const icon = entry.dir ? ICONS.folder : ICONS[kind] || ICONS.file;
    const manage = state.canWrite && state.sourceWritable && !entry.dir;
    return `<div class="file-row ${entry.dir ? 'is-dir' : ''} ${manage ? 'has-manage' : ''}" data-path="${esc(entry.path)}" data-dir="${entry.dir ? 'true' : 'false'}" tabindex="0">
      <div class="file-name">
        <span class="file-icon ${kind === 'dir' ? 'dir' : 't-' + kind}">${icon}</span>
        <span class="file-label" title="${esc(entry.name)}">${esc(entry.name)}</span>
      </div>
      <div class="file-size">${entry.dir ? '—' : fmtSize(entry.size)}</div>
      <div class="file-time">${entry.dir ? '—' : fmtDate(entry.mtime)}</div>
      <div class="file-ops">${entry.dir ? '' : `<button class="mini-btn" data-download="${esc(entry.path)}" title="下载">${ICONS.download}</button>`}${manage ? `<button class="mini-btn" data-manage="${esc(entry.path)}" title="管理">${ICONS.more}</button>` : ''}</div>
    </div>`;
  }

  function fileCard(entry) {
    const kind = entry.dir ? 'dir' : kindOf(entry.name);
    const icon = entry.dir ? ICONS.folder : ICONS[kind] || ICONS.file;
    const meta = entry.dir ? '文件夹' : `${fmtSize(entry.size)} · ${fmtDate(entry.mtime)}`;
    const manage = state.canWrite && state.sourceWritable && !entry.dir;
    return `<div class="file-card" data-path="${esc(entry.path)}" data-dir="${entry.dir ? 'true' : 'false'}" tabindex="0">
      <span class="file-icon ${kind === 'dir' ? 'dir' : 't-' + kind}">${icon}</span>
      <span class="file-label" title="${esc(entry.name)}">${esc(entry.name)}</span>
      <span class="card-meta">${esc(meta)}</span>
      ${manage ? `<button class="mini-btn card-manage" data-manage="${esc(entry.path)}" title="管理">${ICONS.more}</button>` : ''}
    </div>`;
  }

  function renderFiles() {
    const list = sortedEntries();
    el.fileArea.className = `file-area ${state.view === 'grid' ? 'grid' : 'list'}`;

    if (!list.length) {
      const message = state.query ? '没有匹配的文件' : '这个目录是空的';
      el.fileArea.innerHTML = `<div class="empty">
        <span class="empty-icon">${ICONS.box}</span>
        <strong>${esc(message)}</strong>
        <span>${state.query ? '换个关键词试试，或清空搜索框。' : '可以切换到其他文件源，或检查文件源目录是否为空。'}</span>
      </div>`;
      setMeta(state.query ? `筛选「${state.query}」` : '0 个项目');
      return;
    }

    const dirs = list.filter((item) => item.dir).length;
    setMeta(`${list.length} 个项目 · ${dirs} 个文件夹`);

    if (state.view === 'grid') {
      el.fileArea.innerHTML = `<div class="file-grid">${list.map(fileCard).join('')}</div>`;
      return;
    }

    el.fileArea.innerHTML = `<div class="file-head">
        <div class="sortable" data-sort="name">名称 ${sortArrow('name')}</div>
        <div class="sortable" data-sort="size">大小 ${sortArrow('size')}</div>
        <div class="sortable" data-sort="mtime">修改时间 ${sortArrow('mtime')}</div>
        <div></div>
      </div>
      ${list.map(fileRow).join('')}`;
  }

  function renderSkeleton() {
    el.fileArea.className = 'file-area list';
    el.fileArea.innerHTML = `<div class="file-head"><div>名称</div><div>大小</div><div>修改时间</div><div></div></div>
      ${Array.from({ length: 6 })
        .map(() => `<div class="skeleton-row"><div class="skeleton-bar" style="width:${30 + Math.random() * 45}%"></div></div>`)
        .join('')}`;
  }

  function renderError(message) {
    el.fileArea.className = 'file-area list';
    el.fileArea.innerHTML = `<div class="empty">
      <span class="empty-icon">${ICONS.box}</span>
      <strong>无法打开这个目录</strong>
      <span>${esc(message)}</span>
      <button class="btn" data-retry="1" style="margin-top:8px">重试</button>
    </div>`;
    setMeta('加载失败');
  }

  function renderNoSources() {
    el.breadcrumb.innerHTML = '<span class="crumb current">文件库</span>';
    el.fileArea.className = 'file-area list';
    el.fileArea.innerHTML = `<div class="empty">
      <span class="empty-icon">${ICONS.box}</span>
      <strong>还没有配置文件源</strong>
      <span>${state.canWrite ? '在右上角「文件源管理」里添加一个文件源，或在环境变量 FILE_SOURCES 中填写配置。' : '暂无可浏览的文件源，管理员登录后可添加。'}</span>
      ${state.canWrite ? `<button class="btn primary" data-open-admin="1" style="margin-top:8px">${ICONS.plus} 添加文件源</button>` : ''}
    </div>`;
    setMeta('0 个文件源');
  }

  /* ---------------- 文件操作 ---------------- */

  function rawUrl(path, download) {
    return `/api/raw?src=${encodeURIComponent(state.sourceId)}&path=${encodeURIComponent(path)}${download ? '&dl=1' : ''}`;
  }

  function downloadFile(path) {
    const link = document.createElement('a');
    link.href = rawUrl(path, true);
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /* ---------------- 弹窗表单 ---------------- */

  function textDialog({ title, label, value = '', placeholder = '', confirmText = '确定' }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(result);
      };
      openModal(
        `<div class="modal-head">
          <div class="modal-title">${esc(title)}</div>
          <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
        </div>
        <form class="modal-body dialog-body" data-dialog-form>
          <label class="field"><span>${esc(label)}</span><input data-dialog-input value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" /></label>
          <div class="dialog-actions">
            <button class="btn" type="button" data-dialog-cancel>取消</button>
            <button class="btn primary" type="submit">${esc(confirmText)}</button>
          </div>
        </form>`,
        'dialog',
        () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      );
      const form = el.modalRoot.querySelector('[data-dialog-form]');
      const input = el.modalRoot.querySelector('[data-dialog-input]');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const next = input.value.trim();
        if (!next) {
          input.focus();
          return;
        }
        finish(next);
      });
      el.modalRoot.querySelector('[data-dialog-cancel]').addEventListener('click', () => finish(null));
      setTimeout(() => {
        input.focus();
        const dot = input.value.lastIndexOf('.');
        if (dot > 0) input.setSelectionRange(0, dot);
        else input.select();
      }, 30);
    });
  }

  function confirmDialog({ title, message, confirmText = '删除' }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(result);
      };
      openModal(
        `<div class="modal-head">
          <div class="modal-title">${esc(title)}</div>
          <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
        </div>
        <div class="modal-body dialog-body">
          <p class="dialog-message">${esc(message)}</p>
          <div class="dialog-actions">
            <button class="btn" type="button" data-dialog-cancel>取消</button>
            <button class="btn danger-solid" type="button" data-dialog-confirm>${esc(confirmText)}</button>
          </div>
        </div>`,
        'dialog',
        () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        },
      );
      el.modalRoot.querySelector('[data-dialog-cancel]').addEventListener('click', () => finish(false));
      el.modalRoot.querySelector('[data-dialog-confirm]').addEventListener('click', () => finish(true));
    });
  }

  /* ---------------- 预览 ---------------- */

  let closeCurrentModal = null;

  function openModal(html, className = '', onClose = null) {
    closeModal();
    el.modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true">${html}</div></div>`;
    document.body.style.overflow = 'hidden';
    const backdrop = el.modalRoot.firstElementChild;
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeModal();
    });
    closeCurrentModal = () => {
      el.modalRoot.innerHTML = '';
      document.body.style.overflow = '';
      closeCurrentModal = null;
      if (onClose) onClose();
    };
  }

  function closeModal() {
    if (closeCurrentModal) closeCurrentModal();
    else {
      el.modalRoot.innerHTML = '';
      document.body.style.overflow = '';
    }
  }

  function openPreview(path) {
    const entry = state.entries.find((item) => item.path === path);
    if (!entry) return;
    const kind = kindOf(entry.name);
    const inline = rawUrl(entry.path, false);
    const download = rawUrl(entry.path, true);
    const meta = `${fmtSize(entry.size)} · ${fmtDate(entry.mtime)}`;
    const canManage = state.canWrite && state.sourceWritable;
    const canEdit = canManage && (kind === 'text' || kind === 'code');
    let body = '';
    let flush = true;

    if (kind === 'image') {
      body = `<div class="preview-media"><img src="${inline}" alt="${esc(entry.name)}"></div>`;
    } else if (kind === 'video') {
      body = `<div class="preview-media dark"><video src="${inline}" controls autoplay playsinline></video></div>`;
    } else if (kind === 'audio') {
      body = `<div class="preview-media dark"><audio src="${inline}" controls autoplay></audio></div>`;
    } else if (kind === 'pdf') {
      body = `<iframe class="preview-frame" src="${inline}" title="${esc(entry.name)}"></iframe>`;
    } else if (kind === 'text' || kind === 'code') {
      flush = false;
      body = `<pre class="preview-text" id="preview-text">正在读取…</pre>`;
    } else {
      flush = false;
      body = `<div class="preview-note">该类型不支持在线预览，请下载后查看。</div>`;
    }

    openModal(
      `<div class="modal-head">
        <div class="modal-title">${esc(entry.name)}<span class="modal-sub">${esc(meta)}</span></div>
        <div class="modal-actions">
          ${canEdit ? `<button class="btn" data-preview-edit="${esc(entry.path)}">编辑</button>` : ''}
          ${canManage ? `<button class="btn" data-preview-rename="${esc(entry.path)}">重命名</button><button class="btn danger" data-preview-delete="${esc(entry.path)}">删除</button>` : ''}
          <a class="btn" href="${inline}" target="_blank" rel="noopener">新窗口</a>
          <a class="btn primary" href="${download}">下载</a>
          <button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button>
        </div>
      </div>
      <div class="modal-body ${flush ? 'flush' : ''}">${body}</div>`,
      'preview',
    );

    if (kind === 'text' || kind === 'code') {
      const target = $('preview-text');
      api(`/text?src=${encodeURIComponent(state.sourceId)}&path=${encodeURIComponent(entry.path)}`)
        .then((data) => {
          if (!target) return;
          target.textContent = data.text || '（空文件）';
          if (data.truncated) target.textContent += '\n\n… 文件较大，仅显示前 256 KB';
        })
        .catch((error) => {
          if (target) target.textContent = `无法读取文本：${error.message}`;
        });
    }
  }

  /* ---------------- 上传 / 重命名 / 删除 ---------------- */

  function currentSource() {
    return state.sources.find((item) => item.id === state.sourceId) || null;
  }

  function validName(name) {
    const value = String(name || '').trim();
    if (!value) return '名称不能为空';
    if (value === '.' || value === '..') return '名称不合法';
    if (/[\\/]/.test(value)) return '名称不能包含斜杠';
    if (/[\u0000-\u001f\u007f]/.test(value)) return '名称包含非法字符';
    if (value.length > 180) return '名称过长';
    return '';
  }

  function pathInCurrent(name) {
    return state.path === '/' ? `/${name}` : `${state.path}/${name}`;
  }

  async function uploadRaw(path, body, contentType) {
    const res = await fetch(`/api/upload?src=${encodeURIComponent(state.sourceId)}&path=${encodeURIComponent(path)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'x-requested-with': 'vhostea', 'content-type': contentType || 'application/octet-stream' },
      body,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (res.status === 401) showLogin('登录状态已失效，请重新登录');
    if (!res.ok) {
      const error = new Error((data && data.error) || `上传失败（${res.status}）`);
      error.status = res.status;
      throw error;
    }
    return data || {};
  }

  // 不支持分块续传的服务器：整文件 PUT，网络中断时自动重试
  async function uploadSingleWithRetry(path, file, contentType) {
    const maxAttempts = 6;
    for (let attempt = 0; ; attempt++) {
      try {
        return await uploadRaw(path, file, contentType);
      } catch (error) {
        if (error.status || attempt >= maxAttempts - 1) throw error;
        toast(`网络中断，正在自动重连（${attempt + 1}/${maxAttempts}）…`, 'error');
        await waitForOnline();
        await sleep(Math.min(600 * 2 ** attempt, 8000));
      }
    }
  }

  async function fetchUploadOffset(id) {
    const data = await api(`/upload/session?id=${encodeURIComponent(id)}`, { retries: 4 });
    return Number(data.offset) || 0;
  }

  // 发送单个分块；断线后自动查询服务端进度并从断点继续
  async function uploadChunk(id, offset, blob) {
    const maxAttempts = 10;
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch(`/api/upload/session?id=${encodeURIComponent(id)}&offset=${offset}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'x-requested-with': 'vhostea', 'content-type': 'application/octet-stream' },
          body: blob,
        });
      } catch {
        if (attempt >= maxAttempts) throw new Error('上传中断，网络恢复后重新选择该文件即可继续');
        toast('网络中断，正在自动重连…', 'error');
        await waitForOnline();
        await sleep(Math.min(600 * 2 ** attempt, 8000));
        offset = await fetchUploadOffset(id);
        continue;
      }

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (res.status === 401) {
        showLogin('登录状态已失效，请重新登录');
        throw new Error('登录状态已失效');
      }
      // 服务端记录的进度与客户端不一致，按服务端返回的 offset 重新对齐
      if (res.status === 409 && data && Number.isFinite(Number(data.offset))) return Number(data.offset);
      if (!res.ok) {
        const error = new Error((data && data.error) || `上传失败（${res.status}）`);
        error.status = res.status;
        if ((res.status >= 500 || res.status === 429) && attempt < 4) {
          await sleep(Math.min(600 * 2 ** attempt, 6000));
          continue;
        }
        throw error;
      }
      return Number(data && data.offset);
    }
  }

  async function uploadResumable(file, path, index, total) {
    const init = await api('/upload/session', {
      method: 'POST',
      retries: 2,
      body: JSON.stringify({ src: state.sourceId, path, size: file.size, mtime: file.lastModified || 0, name: file.name }),
    });
    const id = init.id;
    if (!id) throw new Error('服务器未返回上传会话');
    const chunkSize = Number(init.chunkSize) || state.caps.chunkSize;
    let offset = Number(init.offset) || 0;
    if (offset > file.size) offset = 0;
    if (offset > 0 && offset < file.size) toast(`${file.name} 从 ${fmtSize(offset)} 处继续上传`);

    while (offset < file.size) {
      const end = Math.min(offset + chunkSize, file.size);
      const next = await uploadChunk(id, offset, file.slice(offset, end));
      if (!Number.isFinite(next) || next < 0 || next > file.size || next === offset) {
        throw new Error('服务器返回的上传进度异常，请重新选择文件续传');
      }
      offset = next;
      toast(`上传中 ${index + 1}/${total}：${file.name} ${Math.round((offset / file.size) * 100)}%`);
    }

    await api(`/upload/session/complete?id=${encodeURIComponent(id)}`, { method: 'POST', retries: 2 });
  }

  async function uploadFiles(fileList) {
    if (!state.canWrite || !state.sourceWritable) {
      toast('当前账号或文件源不可写入', 'error');
      return;
    }
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let ok = 0;
    el.uploadBtn.disabled = true;
    try {
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        if (file.size > state.caps.maxUploadBytes) {
          toast(`${file.name} 超过 ${fmtSize(state.caps.maxUploadBytes)}，已跳过`, 'error');
          continue;
        }
        const nameError = validName(file.name);
        if (nameError) {
          toast(`${file.name}：${nameError}`, 'error');
          continue;
        }
        toast(`正在上传 ${index + 1}/${files.length}：${file.name}`);
        try {
          const target = pathInCurrent(file.name);
          if (state.caps.resumableUpload) await uploadResumable(file, target, index, files.length);
          else await uploadSingleWithRetry(target, file, file.type || 'application/octet-stream');
          ok++;
        } catch (error) {
          toast(`${file.name} 上传失败：${error.message}`, 'error');
        }
      }
      if (ok) {
        toast(`已上传 ${ok} 个文件`);
        await loadDir(state.sourceId, state.path);
      }
    } finally {
      el.uploadBtn.disabled = false;
      el.uploadInput.value = '';
    }
  }

  async function makeFolder() {
    if (!state.canWrite || !state.sourceCanMkdir) return;
    const name = await textDialog({ title: '新建文件夹', label: '文件夹名称', placeholder: '例如：2026 项目' });
    if (!name) return;
    const nameError = validName(name);
    if (nameError) {
      toast(nameError, 'error');
      return;
    }
    try {
      await api('/mkdir', { method: 'POST', body: JSON.stringify({ src: state.sourceId, path: pathInCurrent(name) }) });
      toast('文件夹已创建');
      await loadDir(state.sourceId, state.path);
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  async function renameEntry(path) {
    const entry = state.entries.find((item) => item.path === path);
    if (!entry || !state.canWrite || !state.sourceWritable) return;
    const nextName = await textDialog({ title: '重命名', label: '新名称', value: entry.name });
    if (!nextName || nextName === entry.name) return;
    const nameError = validName(nextName);
    if (nameError) {
      toast(nameError, 'error');
      return;
    }
    const parent = path.slice(0, path.lastIndexOf('/')) || '';
    try {
      await api('/rename', {
        method: 'POST',
        body: JSON.stringify({ src: state.sourceId, from: path, to: `${parent}/${nextName}` }),
      });
      toast('已重命名');
      await loadDir(state.sourceId, state.path);
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  async function deleteEntry(path) {
    const entry = state.entries.find((item) => item.path === path);
    if (!entry || !state.canWrite || !state.sourceWritable) return;
    const confirmed = await confirmDialog({
      title: '删除文件',
      message: `确定删除「${entry.name}」？删除后无法恢复。`,
    });
    if (!confirmed) return;
    try {
      await api('/delete', { method: 'POST', body: JSON.stringify({ src: state.sourceId, path }) });
      toast('已删除');
      await loadDir(state.sourceId, state.path);
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  async function editText(path) {
    const entry = state.entries.find((item) => item.path === path);
    if (!entry || !state.canWrite || !state.sourceWritable) return;
    let data;
    try {
      data = await api(`/text?src=${encodeURIComponent(state.sourceId)}&path=${encodeURIComponent(path)}`);
    } catch (error) {
      toast(error.message, 'error');
      return;
    }
    if (data.truncated) {
      toast('文件较大，在线编辑可能截断内容，已取消', 'error');
      return;
    }
    openModal(
      `<div class="modal-head">
        <div class="modal-title">编辑 ${esc(entry.name)}<span class="modal-sub">${esc(fmtSize(data.size))}</span></div>
        <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
      </div>
      <div class="modal-body editor-body">
        <textarea class="editor-text" data-editor-text spellcheck="false">${esc(data.text || '')}</textarea>
        <div class="dialog-actions">
          <button class="btn" data-close="1">取消</button>
          <button class="btn primary" data-editor-save="${esc(path)}">保存</button>
        </div>
      </div>`,
      'editor',
    );
  }

  function openManage(path) {
    const entry = state.entries.find((item) => item.path === path);
    if (!entry || !state.canWrite || !state.sourceWritable) return;
    const kind = kindOf(entry.name);
    const editable = kind === 'text' || kind === 'code';
    openModal(
      `<div class="modal-head">
        <div class="modal-title">${esc(entry.name)}<span class="modal-sub">${esc(fmtSize(entry.size))} · ${esc(fmtDate(entry.mtime))}</span></div>
        <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
      </div>
      <div class="modal-body dialog-body">
        <p class="dialog-message">选择要对这个文件执行的操作。</p>
        <div class="manage-actions">
          ${editable ? `<button class="btn" data-manage-edit="${esc(path)}">${ICONS.edit} 编辑内容</button>` : ''}
          <button class="btn" data-manage-rename="${esc(path)}">重命名</button>
          <button class="btn danger" data-manage-delete="${esc(path)}">删除</button>
        </div>
      </div>`,
      'dialog',
    );
  }

  /* ---------------- 文件源管理 ---------------- */

  // 地址与端口分开展示：保存时再拼回 baseUrl
  function splitPort(value) {
    const url = String(value || '');
    const match = /^([a-z][a-z0-9+.-]*:\/\/(?:\[[^\]]+\]|[^\/:?#]+)):(\d+)(?=[\/?#]|$)/i.exec(url);
    if (!match) return { base: url, port: '' };
    return { base: match[1] + url.slice(match[0].length), port: match[2] };
  }

  function applyPort(value, port) {
    const url = String(value || '').trim();
    const p = String(port || '').trim();
    if (!p) return url;
    if (!url) throw new Error('请先填写文件源地址，再填端口');
    if (!/^\d+$/.test(p) || Number(p) < 1 || Number(p) > 65535) throw new Error('端口必须是 1-65535 的数字');
    const { base } = splitPort(url);
    const match = /^([a-z][a-z0-9+.-]*:\/\/(?:\[[^\]]+\]|[^\/:?#]+))/i.exec(base);
    if (!match) return url;
    return `${match[1]}:${p}${base.slice(match[1].length)}`;
  }

  function toDraft(source) {
    const address = splitPort(source.baseUrl || '');
    return {
      id: source.id || '',
      name: source.name || '',
      type: source.type || 'autoindex',
      baseUrl: address.base,
      port: address.port,
      note: source.note || '',
      writable: source.writable === false ? 'false' : 'true',
      binding: source.binding || '',
      prefix: source.prefix || '',
      username: (source.auth && source.auth.username) || '',
      password: (source.auth && source.auth.password) || '',
      headersRaw: source.headers ? JSON.stringify(source.headers, null, 2) : '',
    };
  }

  function draftToSource(draft) {
    const source = {
      id: draft.id.trim(),
      name: draft.name.trim(),
      type: draft.type,
      note: draft.note.trim(),
    };

    if (draft.writable === 'false') source.writable = false;

    if (draft.type === 'r2') {
      source.binding = draft.binding.trim() || 'BUCKET';
      if (draft.prefix.trim()) source.prefix = draft.prefix.trim();
    } else {
      source.baseUrl = applyPort(draft.baseUrl, draft.port);
    }

    if (draft.type !== 'r2') {
      if (draft.username || draft.password) source.auth = { username: draft.username, password: draft.password };
      const rawHeaders = draft.headersRaw.trim();
      if (rawHeaders) {
        let headers;
        try {
          headers = JSON.parse(rawHeaders);
        } catch {
          throw new Error('自定义请求头必须是合法的 JSON 对象');
        }
        if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new Error('自定义请求头必须是 JSON 对象');
        source.headers = headers;
      }
    }
    return source;
  }

  function applyTypeVisibility(card) {
    const typeInput = card && card.querySelector('[data-admin-field="type"]');
    if (!typeInput) return;
    const isR2 = typeInput.value === 'r2';
    card.querySelectorAll('[data-r2-field]').forEach((el) => el.classList.toggle('hidden', !isR2));
    card.querySelectorAll('[data-http-field]').forEach((el) => el.classList.toggle('hidden', isR2));
  }

  function openPasswordModal() {
    if (!state.canWrite) return;
    const min = state.passwordMin || 10;
    openModal(
      `<div class="modal-head">
        <div class="modal-title">修改管理员密码</div>
        <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
      </div>
      <div class="modal-body">
        <p class="admin-intro">系统只有这一个管理员账号。密码至少 ${min} 位，以 PBKDF2 哈希保存在服务端，不会下发到浏览器。修改成功后所有已登录会话立即失效，需要用新密码重新登录。</p>
        <div class="admin-grid">
          <label class="field span-2"><span>当前密码</span><input type="password" data-pwd="current" autocomplete="current-password"></label>
          <label class="field span-2"><span>新密码（至少 ${min} 位）</span><input type="password" data-pwd="next" autocomplete="new-password"></label>
          <label class="field span-2"><span>确认新密码</span><input type="password" data-pwd="confirm" autocomplete="new-password"></label>
        </div>
        <div class="admin-result" data-pwd-result></div>
        <div class="admin-actions">
          <button class="btn primary" data-pwd-save="1">保存新密码</button>
          <button class="btn" data-close="1">取消</button>
        </div>
      </div>`,
      'admin',
    );
    const input = el.modalRoot.querySelector('[data-pwd="current"]');
    if (input) setTimeout(() => input.focus(), 30);
  }

  async function savePassword(button) {
    const field = (name) => el.modalRoot.querySelector(`[data-pwd="${name}"]`);
    const result = el.modalRoot.querySelector('[data-pwd-result]');
    const current = field('current');
    const next = field('next');
    const confirm = field('confirm');
    if (!current || !next || !confirm || !result) return;

    const fail = (message) => {
      result.className = 'admin-result err';
      result.textContent = message;
    };
    if (!current.value) return fail('请输入当前密码');
    if (next.value.length < state.passwordMin) return fail(`新密码至少 ${state.passwordMin} 位`);
    if (next.value !== confirm.value) return fail('两次输入的新密码不一致');

    button.disabled = true;
    button.textContent = '保存中…';
    try {
      await api('/admin/password', {
        method: 'POST',
        redirectOn401: false,
        body: JSON.stringify({ currentPassword: current.value, newPassword: next.value }),
      });
      closeModal();
      state.user = null;
      state.sources = [];
      state.entries = [];
      el.userChip.textContent = '';
      showLogin('密码已更新，请使用新密码重新登录');
    } catch (error) {
      fail(error.message);
    } finally {
      button.disabled = false;
      button.textContent = '保存新密码';
    }
  }

  async function openAdmin() {
    if (!state.canWrite) {
      toast('当前账号没有管理权限', 'error');
      return;
    }
    try {
      const data = await api('/admin/sources');
      state.adminDraft = (data.sources || []).map(toDraft);
      state.adminTypes = data.types || [];
      state.adminStorage = !!data.storage;
      renderAdmin();
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function adminCard(draft, index) {
    const typeOptions = state.adminTypes
      .map((type) => `<option value="${esc(type.id)}" ${draft.type === type.id ? 'selected' : ''}>${esc(type.label)}</option>`)
      .join('');
    return `<div class="admin-card" data-index="${index}">
      <div class="admin-card-head">
        <strong>${esc(draft.name || '未命名文件源')}</strong>
        <button class="btn ghost danger" data-admin-remove="${index}">删除</button>
      </div>
      <div class="admin-grid">
        <label class="field"><span>名称</span><input data-admin-field="name" value="${esc(draft.name)}" placeholder="例如：素材库"></label>
        <label class="field"><span>标识（用于地址）</span><input data-admin-field="id" value="${esc(draft.id)}" placeholder="media" autocapitalize="off"></label>
        <label class="field"><span>类型</span><select data-admin-field="type">${typeOptions}</select></label>
        <label class="field span-2" data-http-field><span>文件源地址（仅保存在服务端，不会下发到浏览器）</span><input data-admin-field="baseUrl" value="${esc(draft.baseUrl)}" placeholder="https://files.example.com/files"></label>
        <label class="field" data-http-field><span>端口（可选）</span><input data-admin-field="port" value="${esc(draft.port)}" placeholder="8080" inputmode="numeric" autocapitalize="off"></label>
        <label class="field" data-r2-field><span>R2 绑定名称</span><input data-admin-field="binding" value="${esc(draft.binding)}" placeholder="BUCKET" autocapitalize="off"></label>
        <label class="field" data-r2-field><span>对象前缀（可选）</span><input data-admin-field="prefix" value="${esc(draft.prefix)}" placeholder="public/"></label>
        <label class="field"><span>备注</span><input data-admin-field="note" value="${esc(draft.note)}" placeholder="例如：家里 NAS"></label>
        <label class="field" data-http-field><span>Basic 认证用户名（可选）</span><input data-admin-field="username" value="${esc(draft.username)}" autocomplete="off"></label>
        <label class="field" data-http-field><span>Basic 认证密码（可选）</span><input data-admin-field="password" type="password" value="${esc(draft.password)}" autocomplete="new-password"></label>
        <label class="field span-2" data-http-field><span>自定义请求头（JSON，可选）</span><textarea data-admin-field="headersRaw" placeholder='{"Authorization":"Bearer xxx"}'>${esc(draft.headersRaw)}</textarea></label>
      </div>
      <div class="admin-actions">
        <button class="btn" data-admin-test="${index}">测试连接</button>
        <span class="admin-result" data-admin-result="${index}"></span>
      </div>
    </div>`;
  }

  function renderAdmin() {
    const notice = state.adminStorage
      ? ''
      : `<div class="notice">当前未绑定 KV，网页端的修改无法保存。请先在 Cloudflare 控制台为本项目创建 KV 命名空间并绑定为 <code>KV</code>，或用环境变量 <code>FILE_SOURCES</code> 配置。</div>`;
    const cards = state.adminDraft.map(adminCard).join('') || '<div class="empty" style="padding:32px 0"><strong>还没有文件源</strong><span>点击下方「新增文件源」开始配置。</span></div>';
    openModal(
      `<div class="modal-head">
        <div class="modal-title">文件源管理</div>
        <div class="modal-actions"><button class="icon-btn" data-close="1" title="关闭">${ICONS.close}</button></div>
      </div>
      <div class="modal-body">
        <p class="admin-intro">文件源可以是 nginx / Apache / Caddy 的目录索引、nginx JSON 索引、WebDAV、自定义 JSON 清单，或绑定到本项目的 Cloudflare R2 存储桶。所有文件都由后端统一代理，源站地址、端口和凭据只保存在服务端，不会下发到浏览器。KV 只保存这份配置（单键 ≤256KB），文件内容不会写入 KV；读写量按免费额度的 80% 设限。</p>
        ${notice}
        <div id="admin-list">${cards}</div>
        <div class="admin-footer">
          <button class="btn" data-admin-add="1">${ICONS.plus} 新增文件源</button>
          <div style="display:flex;gap:8px">
            <button class="btn" data-close="1">取消</button>
            <button class="btn primary" data-admin-save="1" ${state.adminStorage ? '' : 'disabled'}>保存</button>
          </div>
        </div>
      </div>`,
      'admin',
    );
    el.modalRoot.querySelectorAll('.admin-card').forEach(applyTypeVisibility);
  }

  function rerenderAdminPreserving() {
    const active = document.activeElement;
    const field = active && active.dataset ? active.dataset.adminField : null;
    const index = active && active.closest ? active.closest('.admin-card')?.dataset.index : null;
    renderAdmin();
    if (field && index != null) {
      const input = el.modalRoot.querySelector(`.admin-card[data-index="${index}"] [data-admin-field="${field}"]`);
      if (input) input.focus();
    }
  }

  /* ---------------- 事件绑定 ---------------- */

  el.sourceList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-source]');
    if (!button) return;
    const hash = hashFor(button.dataset.source, '/');
    if (location.hash === hash) loadDir(button.dataset.source, '/');
    else location.hash = hash;
  });

  el.breadcrumb.addEventListener('click', (event) => {
    const crumb = event.target.closest('[data-path]');
    if (!crumb || crumb.classList.contains('current')) return;
    navigate(crumb.dataset.path);
  });

  el.search.addEventListener('input', () => {
    state.query = el.search.value;
    if (!state.loading) renderFiles();
  });

  el.viewBtn.innerHTML = state.view === 'grid' ? ICONS.list : ICONS.grid;
  el.viewBtn.addEventListener('click', () => {
    state.view = state.view === 'grid' ? 'list' : 'grid';
    localStorage.setItem('vh_view', state.view);
    el.viewBtn.innerHTML = state.view === 'grid' ? ICONS.list : ICONS.grid;
    el.viewBtn.classList.toggle('active', state.view === 'grid');
    renderFiles();
  });

  el.refreshBtn.addEventListener('click', () => {
    if (state.sourceId) loadDir(state.sourceId, state.path);
  });

  el.adminBtn.addEventListener('click', openAdmin);
  el.passwordBtn.addEventListener('click', openPasswordModal);
  el.uploadBtn.addEventListener('click', () => el.uploadInput.click());
  el.uploadInput.addEventListener('change', () => uploadFiles(el.uploadInput.files));
  el.mkdirBtn.addEventListener('click', makeFolder);

  el.fileArea.addEventListener('click', (event) => {
    const manage = event.target.closest('[data-manage]');
    if (manage) {
      event.stopPropagation();
      openManage(manage.dataset.manage);
      return;
    }
    if (event.target.closest('[data-open-admin]')) {
      openAdmin();
      return;
    }
    if (event.target.closest('[data-retry]')) {
      if (state.sourceId) loadDir(state.sourceId, state.path);
      return;
    }
    const sort = event.target.closest('[data-sort]');
    if (sort) {
      const key = sort.dataset.sort;
      if (state.sort.key === key) state.sort.dir *= -1;
      else state.sort = { key, dir: key === 'name' ? 1 : -1 };
      renderFiles();
      return;
    }
    const download = event.target.closest('[data-download]');
    if (download) {
      event.stopPropagation();
      downloadFile(download.dataset.download);
      return;
    }
    const target = event.target.closest('[data-path]');
    if (!target) return;
    if (target.dataset.dir === 'true') navigate(target.dataset.path);
    else openPreview(target.dataset.path);
  });

  el.fileArea.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('[data-path]');
    if (!target) return;
    event.preventDefault();
    if (target.dataset.dir === 'true') navigate(target.dataset.path);
    else openPreview(target.dataset.path);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && el.modalRoot.firstElementChild) closeModal();
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) {
      closeModal();
      return;
    }

    const previewRename = event.target.closest('[data-preview-rename]');
    if (previewRename) {
      closeModal();
      renameEntry(previewRename.dataset.previewRename);
      return;
    }
    const previewDelete = event.target.closest('[data-preview-delete]');
    if (previewDelete) {
      closeModal();
      deleteEntry(previewDelete.dataset.previewDelete);
      return;
    }
    const previewEdit = event.target.closest('[data-preview-edit]');
    if (previewEdit) {
      closeModal();
      editText(previewEdit.dataset.previewEdit);
      return;
    }
    const manageRename = event.target.closest('[data-manage-rename]');
    if (manageRename) {
      closeModal();
      renameEntry(manageRename.dataset.manageRename);
      return;
    }
    const manageDelete = event.target.closest('[data-manage-delete]');
    if (manageDelete) {
      closeModal();
      deleteEntry(manageDelete.dataset.manageDelete);
      return;
    }
    const manageEdit = event.target.closest('[data-manage-edit]');
    if (manageEdit) {
      closeModal();
      editText(manageEdit.dataset.manageEdit);
      return;
    }
    const editorSave = event.target.closest('[data-editor-save]');
    if (editorSave) {
      const textarea = el.modalRoot.querySelector('[data-editor-text]');
      if (!textarea) return;
      editorSave.disabled = true;
      editorSave.textContent = '保存中…';
      uploadRaw(editorSave.dataset.editorSave, textarea.value, 'text/plain; charset=utf-8')
        .then(async () => {
          toast('已保存');
          closeModal();
          await loadDir(state.sourceId, state.path);
        })
        .catch((error) => {
          toast(error.message, 'error');
          editorSave.disabled = false;
          editorSave.textContent = '保存';
        });
      return;
    }

    const remove = event.target.closest('[data-admin-remove]');
    if (remove) {
      const index = Number(remove.dataset.adminRemove);
      state.adminDraft.splice(index, 1);
      renderAdmin();
      return;
    }
    const add = event.target.closest('[data-admin-add]');
    if (add) {
      state.adminDraft.push({
        id: `src${state.adminDraft.length + 1}`,
        name: '',
        type: 'autoindex',
        baseUrl: '',
        port: '',
        note: '',
        writable: 'true',
        binding: 'BUCKET',
        prefix: '',
        username: '',
        password: '',
        headersRaw: '',
      });
      renderAdmin();
      const cards = el.modalRoot.querySelectorAll('.admin-card');
      const last = cards[cards.length - 1];
      const nameInput = last && last.querySelector('[data-admin-field="name"]');
      if (nameInput) nameInput.focus();
      return;
    }
    const save = event.target.closest('[data-admin-save]');
    if (save) {
      saveSources().catch((error) => toast(error.message, 'error'));
      return;
    }
    const test = event.target.closest('[data-admin-test]');
    if (test) {
      const index = Number(test.dataset.adminTest);
      testSource(index, test);
      return;
    }
    const pwdSave = event.target.closest('[data-pwd-save]');
    if (pwdSave) {
      savePassword(pwdSave);
    }
  });

  function syncAdminField(field) {
    const card = field.closest('.admin-card');
    const index = Number(card.dataset.index);
    const draft = state.adminDraft[index];
    if (!draft) return;
    draft[field.dataset.adminField] = field.value;
    if (field.dataset.adminField === 'name') {
      const title = card.querySelector('.admin-card-head strong');
      if (title) title.textContent = field.value || '未命名文件源';
    }
    if (field.dataset.adminField === 'type') applyTypeVisibility(card);
  }

  document.addEventListener('input', (event) => {
    const field = event.target.closest('[data-admin-field]');
    if (field) syncAdminField(field);
  });

  document.addEventListener('change', (event) => {
    const field = event.target.closest('[data-admin-field]');
    if (field) syncAdminField(field);
  });

  async function testSource(index, button) {
    const draft = state.adminDraft[index];
    const result = el.modalRoot.querySelector(`[data-admin-result="${index}"]`);
    if (!draft || !result) return;
    let source;
    try {
      source = draftToSource(draft);
    } catch (error) {
      result.className = 'admin-result err';
      result.textContent = error.message;
      return;
    }
    button.disabled = true;
    result.className = 'admin-result';
    result.textContent = '正在连接…';
    try {
      const data = await api('/admin/test', { method: 'POST', body: JSON.stringify({ source, path: '/' }) });
      if (!data.ok) {
        result.className = 'admin-result err';
        result.textContent = data.error || '连接失败';
        return;
      }
      const names = (data.sample || []).map((item) => item.name).join('、');
      result.className = 'admin-result ok';
      result.textContent = `连接成功，根目录 ${data.count} 个项目${names ? `：${names}` : ''}`;
    } catch (error) {
      result.className = 'admin-result err';
      result.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function saveSources() {
    const payload = state.adminDraft.map(draftToSource);
    await api('/admin/sources', { method: 'POST', body: JSON.stringify({ sources: payload }) });
    const data = await api('/sources');
    state.sources = data.sources || [];
    state.storage = !!data.storage;
    closeModal();
    renderSources();
    renderStorageHint();
    toast('文件源已保存');
    if (!state.sources.length) {
      renderNoSources();
      return;
    }
    if (!state.sources.some((item) => item.id === state.sourceId)) {
      location.hash = hashFor(state.sources[0].id, '/');
    } else {
      loadDir(state.sourceId, state.path);
    }
  }

  /* ---------------- 初始化 ---------------- */

  window.addEventListener('offline', () => toast('网络已断开，恢复后将自动重连', 'error'));
  window.addEventListener('online', () => {
    toast('网络已恢复');
    if (pendingReload && state.sourceId) {
      pendingReload = false;
      loadDir(state.sourceId, state.path);
    }
  });

  el.viewBtn.classList.toggle('active', state.view === 'grid');
  startApp();
})();
