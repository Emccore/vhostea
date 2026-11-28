# auth.md

本文件说明自动化客户端（agents）如何访问 **vHOSTea 文件库**（`https://file.2008828.xyz`）。

## 面向的客户端

只需要浏览、预览或下载公开文件的 agent。文件库没有账号体系，也没有 OAuth 授权服务器，因此不提供 `/.well-known/oauth-protected-resource` 或 `/.well-known/oauth-authorization-server` 元数据。

## 公开读取（无需凭据）

以下接口对所有人开放，不需要注册、令牌或 Cookie：

| 接口 | 说明 |
| --- | --- |
| `GET /api/sources` | 列出公开文件源 |
| `GET /api/list?src=<id>&path=<path>` | 列出目录 |
| `GET /api/raw?src=<id>&path=<path>` | 下载文件 |
| `GET /api/text?src=<id>&path=<path>` | 预览文本 |
| `GET /api/health` | 健康检查 |
| `GET /api/capabilities` | 服务能力 |

MCP 客户端可使用 Streamable HTTP 端点 `POST https://file.2008828.xyz/mcp`，能力清单见 `/.well-known/mcp/server-card.json`。

## 受保护操作

上传、重命名、删除、新建目录、管理文件源与修改密码需要唯一管理员账号的会话 Cookie。系统不支持 agent 自助注册，也不会签发 OAuth 访问令牌。

## 凭据使用

管理员凭据只能提交到 `POST /api/login`（仅 HTTPS），登录成功后服务端设置 `HttpOnly` 会话 Cookie；请勿把凭据发送到其它任何接口。
