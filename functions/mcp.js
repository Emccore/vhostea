// 只读 MCP 服务（Streamable HTTP）：供 agent 列出文件源、浏览目录
import { loadSources, findSource, listDirectory, normalizePath, publicSource } from './_lib/sources.js';

const SERVER_INFO = { name: 'vhostea', version: '1.0.0' };
const PROTOCOL_VERSION = '2025-06-18';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, mcp-session-id, mcp-protocol-version',
  'access-control-expose-headers': 'mcp-session-id',
};

const TOOLS = [
  {
    name: 'list_sources',
    description: '列出所有公开文件源（只读）',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_files',
    description: '列出某个文件源指定目录下的文件与子目录（只读）',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: '文件源 ID，来自 list_sources' },
        path: { type: 'string', description: '目录路径，默认 /' },
      },
      required: ['source'],
      additionalProperties: false,
    },
  },
];

function rpc(id, result) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS_HEADERS },
  });
}

function rpcError(id, code, message) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS_HEADERS },
  });
}

async function runTool(env, name, args = {}) {
  if (name === 'list_sources') {
    const sources = await loadSources(env);
    return { sources: sources.map(publicSource), storage: !!env.KV };
  }
  if (name === 'list_files') {
    const id = String(args.source || '').trim();
    if (!id) throw new Error('缺少参数 source');
    const source = await findSource(env, id);
    if (!source) throw new Error(`未找到文件源：${id}`);
    const path = normalizePath(args.path || '/');
    const entries = await listDirectory(env, source, path);
    return { source: id, path, entries };
  }
  throw new Error(`未知工具：${name}`);
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return new Response('仅支持 POST（Streamable HTTP）', {
      status: 405,
      headers: { allow: 'POST, OPTIONS', ...CORS_HEADERS },
    });
  }

  let message;
  try {
    message = await request.json();
  } catch {
    return rpcError(null, -32700, '请求体不是合法 JSON');
  }
  if (!message || Array.isArray(message) || typeof message.method !== 'string') {
    return rpcError(null, -32600, '无效的 JSON-RPC 请求');
  }

  const { id = null, method, params = {} } = message;

  if (method.startsWith('notifications/')) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  switch (method) {
    case 'initialize':
      return rpc(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
        serverInfo: SERVER_INFO,
        instructions: '只读文件库：先调用 list_sources 获取文件源，再用 list_files 浏览目录。',
      });
    case 'ping':
      return rpc(id, {});
    case 'tools/list':
      return rpc(id, { tools: TOOLS });
    case 'tools/call': {
      const name = String(params.name || '');
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const data = await runTool(env, name, args);
        return rpc(id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
      } catch (error) {
        return rpc(id, { content: [{ type: 'text', text: error.message || String(error) }], isError: true });
      }
    }
    case 'resources/list':
      return rpc(id, { resources: [] });
    case 'resources/templates/list':
      return rpc(id, { resourceTemplates: [] });
    case 'prompts/list':
      return rpc(id, { prompts: [] });
    default:
      return rpcError(id, -32601, `不支持的方法：${method}`);
  }
}
