// 通用 HTTP 工具：统一 JSON 响应、错误类型、请求体读取
export class HttpError extends Error {
  constructor(status, message, code = '', headers = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function json(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(JSON.stringify(data), { status: init.status || 200, headers });
}

export function fail(status, message, code = '') {
  return json({ error: message, code: code || undefined }, { status });
}

export async function readJson(request, limit = 16 * 1024) {
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, '请求体过大');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, '请求体不是合法的 JSON');
  }
}
