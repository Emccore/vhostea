# vhostea

基于 **Cloudflare Pages（Functions）** 的轻量在线文件库：账号密码登录，页面简洁，文件留在你自己的服务器或 R2 存储桶里。所有文件统一由后端代理，浏览器拿不到源站地址、端口或凭据；支持 5 种文件源同时挂载。系统只开放一个管理员账号，可在线上传、重命名、删除和编辑文本。

也可以直接用内置的 Node.js 服务器独立部署：默认监听 **28090** 端口并启用 **TLS 加密收发**，额外支持分块断点续传与断线自动重连。直连服务器单文件上限 **500GB**（32MB 分块）；经 Cloudflare Pages 代理时仍受 Pages 请求体限制（约 95MB）。

- 前端：原生 HTML/CSS/JS，零构建、零依赖
- 后端：Pages Functions，单入口路由 + 4 个工具模块；另带零依赖 Node.js 独立服务器
- 文件源：HTML 目录索引、nginx JSON 索引、WebDAV、自定义 JSON 清单、Cloudflare R2
- 不需要数据库；绑定 KV 后即可在网页端管理文件源

![界面预览](docs/preview.png)

---

## 功能

**账号与权限**

- 只允许一个管理员账号（`AUTH_USER`），不存在访客或其它账号
- 无需登录即可浏览、预览和下载；上传、重命名、删除、新建文件夹、编辑文本和管理文件源仍需管理员登录
- 管理员可浏览、预览、下载，以及上传、重命名、删除、新建文件夹、编辑文本、管理文件源
- 密码可用 PBKDF2-SHA256（10 万次迭代，Cloudflare Workers 上限）哈希保存，支持在网页里自行修改
- 会话使用 HMAC-SHA256 签名的 HttpOnly Cookie，默认 12 小时，可配置
- 防暴力破解：失败后随机延迟；同一 IP 15 分钟内失败 5 次锁定 5 分钟，继续失败按 10/20/40… 分钟逐级翻倍（最长 24 小时）；同一账号跨 IP 失败 30 次也会被锁定
- 独立服务器默认只按真实连接 IP 限流，客户端伪造 `X-Forwarded-For` 无效；仅 `TRUST_PROXY=1` 时才信任反向代理头
- 浏览、预览、下载接口对访客开放；写操作与管理接口要求管理员会话，静态页面本身不含任何文件数据

**浏览与预览**

- 多文件源切换、面包屑导航、目录内搜索、按名称/大小/时间排序
- 列表 / 网格两种视图（记忆偏好），浅色 / 深色自动适配，移动端可用
- 在线预览：图片、视频、音频、PDF、文本与代码（前 256 KB）
- 音乐直接在页面内播放，视频支持进度条与拖动，图片适应屏幕
- 下载统一走服务端代理，支持 `Range`（断点续传、拖动进度条），中文文件名正确

**统一加密与地址隐藏**

- 所有文件内容都由后端代理返回，不再使用 302 直连，浏览器无法获得源站地址、端口或凭据
- `/api/sources` 只返回展示用的名称、类型、备注，不包含 `baseUrl`、`host` 或认证信息
- 独立服务器默认启用 TLS（HTTPS）加密收发；Cloudflare Pages 本身强制 HTTPS
- 文件源配置只保存在服务端（KV / 本地数据目录），管理接口仅管理员可访问

**文件源**

- 五种类型可同时加载，服务端适配，前端无感
- 支持 Basic 认证、自定义请求头（Bearer Token 等）
- R2 通过 Pages 的 R2 绑定读写，所有对象同样由后端代理
- WebDAV 与 R2 支持管理员写入；目录索引 / JSON 清单等只读源不显示上传入口
- 绑定 KV 后可在页面右上角「文件源管理」里新增、编辑、测试连接、保存

**文件管理**

- 管理员在 WebDAV / R2 源可直接上传（支持多选）、新建文件夹、重命名、删除，文本与代码可在线编辑
- 上传与修改都走原始文件流，不经过 JSON 编码；单次上限 95MB，同名文件会直接覆盖
- 独立服务器支持分块断点续传：断网自动重连，刷新页面后重新选择同一文件可从服务端断点继续
- 可写源的文件右侧会出现「…」菜单，预览弹窗里也有对应操作

![管理员文件操作](docs/manage.png)

**安全细节**

- 会话签名后只对应唯一管理员，上传/修改接口同时校验管理员会话与 `X-Requested-With`
- 路径规范化，拒绝 `..`、控制字符，杜绝路径穿越
- HTML / SVG / JS / XML 等可执行类型强制 `attachment` + `CSP: sandbox`，避免同源 XSS
- 管理接口校验 `X-Requested-With`，配合 `SameSite=Lax` 抵御 CSRF

---

## 快速开始（本地）

需要 Node.js 18+。

```bash
npm install
cp .dev.vars.example .dev.vars   # 修改账号密码、SESSION_SECRET、FILE_SOURCES
npm run dev                      # http://localhost:8788
```

如需在本地体验网页端管理文件源，并测试 R2：

```bash
# 本地 R2 桶，绑定名 BUCKET，桶名 vhostea-files
npx wrangler r2 object put vhostea-files/public/hello.txt --file hello.txt --local
npx wrangler pages dev --kv=KV
```

启动后在「文件源管理」里新增一个 `type: "r2"`、`binding: "BUCKET"` 的源，就能浏览这些对象。

`.dev.vars` 是 dotenv 格式，`FILE_SOURCES` 必须写成**单行 JSON**（示例里用单引号包裹）。在 Cloudflare 控制台里配置时可以直接粘贴多行 JSON。

系统只允许一个管理员账号，不需要也不会创建访客账号。密码至少 10 位；部署后可在网页右上角的钥匙按钮中修改，修改后旧会话全部失效。

生成密码哈希与随机会话密钥：

```bash
node scripts/hash-password.mjs '你的密码'   # 输出 pbkdf2_sha256$100000$...
node scripts/gen-secret.mjs                # 输出 64 位十六进制
```

---

## 独立服务器（Node.js，默认 28090 端口）

除 Cloudflare Pages 外，仓库自带一个零依赖的 Node.js 服务器，复用全部 API 逻辑，默认在 **28090** 端口以 **TLS 加密收发**，并额外提供分块断点续传。

```bash
bash server/install.sh                      # 交互设置管理员密码（直接回车则自动生成）
bash server/install.sh --password 你的密码    # 非交互指定密码（至少 10 位）
npm run serve                               # 等价于 node server/index.mjs
# 打开 https://localhost:28090

# 也可以一步安装 systemd 服务（需要 root）
sudo bash server/install.sh --systemd
```

- `server/install.sh` 会写入唯一管理员密码（只保存 PBKDF2 哈希，不写明文）、随机 `SESSION_SECRET`、端口和 TLS 配置，并自动备份旧 `.dev.vars`
- 安装后仍可在网页右上角钥匙按钮中自行修改密码
- 首次启动会用 `openssl` 在 `server/certs/` 自动生成自签证书；浏览器首次访问需要手动信任
- `TLS=auto`（默认）/ `on`（强制 HTTPS）/ `off`（HTTP 明文）
- `PORT` 默认 `28090`，`HOST` 默认 `0.0.0.0`
- 已有证书时用 `TLS_CERT` / `TLS_KEY` 指定 PEM 文件，`TLS_SAN` 可改自签证书的 SAN
- `data/` 保存文件源配置（替代 KV）、上传临时分块和自动生成的会话密钥，可随时删除重置
- 可写文件源仍为 WebDAV；独立服务器没有 R2 绑定，R2 源只能浏览/下载，不能作为上传目标
- 单文件上限 `MAX_UPLOAD_MB` 默认 **512000（500GB）**，分块 `UPLOAD_CHUNK_MB` 默认 **32**
- 500GB 文件在合并阶段以流式 PUT 写入 WebDAV，不会把整个文件读进内存；临时分块需要服务器本地有足够磁盘空间
- 超过 1GB 的合并写入会改用 `node:http(s)` 直连 WebDAV，避免内置 fetch 的 5 分钟超时；如果上游只能走 `HTTP_PROXY`，可调大 `LARGE_UPLOAD_DIRECT_MB`（默认 1024）让大文件继续走代理路径
- 整文件 `PUT /api/upload` 只用于编辑器保存/兼容，上限 128MB；大文件请走分块会话接口
- 部署在 nginx / Caddy 等反向代理后时设置 `TRUST_PROXY=1`，否则按真实 socket IP 限流；经 Cloudflare Pages 代理时单文件仍受 Pages 限制（约 95MB）

### 断点续传与自动重连

前端启动时会调用 `GET /api/capabilities`，当服务器返回 `resumableUpload: true` 时走分块上传：

1. `POST /api/upload/session` 创建或复用会话，返回服务端已保存的 `offset`
2. 按 `chunkSize` 用 `PATCH /api/upload/session?id=&offset=` 逐块追加
3. 全部传完后 `POST /api/upload/session/complete?id=` 合并并写入文件源

网络中断时前端会暂停、查询服务端进度并自动重连；刷新页面后重新选择同一个文件，会根据 `源 + 路径 + 大小 + 修改时间` 命中旧会话并从断点继续。Cloudflare Pages 没有本地磁盘，`/api/capabilities` 返回 `resumableUpload: false`，仍使用整文件 PUT + 自动重试（上传上限 95MB）。

---

## 部署到 Cloudflare Pages

### 方式一：Wrangler CLI（最快）

```bash
npx wrangler login
npx wrangler pages project create vhostea --production-branch main

# 使用 R2 时先建桶（名字与 wrangler.toml 里的 bucket_name 一致）
npx wrangler r2 bucket create vhostea-files

npx wrangler pages deploy            # 读取 wrangler.toml 的 pages_build_output_dir=public

# 配置密钥（按提示输入值）
npx wrangler pages secret put AUTH_PASSWORD --project-name vhostea
npx wrangler pages secret put SESSION_SECRET --project-name vhostea
```

`FILE_SOURCES`、`AUTH_USER`、`SESSION_TTL_HOURS` 也可以在 `wrangler.toml` 的 `[vars]` 里配置，或用 `wrangler pages secret put`。

> 不用 R2 时，把 `wrangler.toml` 里的 `[[r2_buckets]]` 整段删掉或注释，避免部署时要求桶存在。

### 方式二：Git 集成

1. 把本目录推到 GitHub / GitLab
2. Cloudflare 控制台 → Workers & Pages → Create → Pages → 连接仓库
3. 构建命令留空，输出目录填 `public`
4. 在 Settings → Environment variables 添加上面的变量，重新部署

### 可选：绑定 KV（开启网页端文件源管理）

```bash
npx wrangler kv namespace create KV
# 把输出的 id 写入 wrangler.toml 的 [[kv_namespaces]]，然后重新部署
```

也可以在控制台：Pages 项目 → Settings → Bindings → Add → KV namespace，变量名填 `KV`。

> 绑定 KV 后，**KV 中的配置优先于 `FILE_SOURCES`**：页面里保存一次后，环境变量就不再生效。

### KV 额度守卫（不超过免费额度的 80%）

Cloudflare KV 免费额度为 **10 万次读取/天、1000 次写入/天、1GB 存储**。本项目把 80% 作为硬上限：

| 指标 | 免费额度 | 80% 上限 | 本项目实际用量 |
| --- | --- | --- | --- |
| 读取 | 100000/天 | 80000/天 | 配置缓存 60 秒，2 个键最多约 2880 次/天/实例 |
| 写入 | 1000/天 | 800/天 | 只有「保存文件源」「修改密码」会写；达到 800 次/天/实例直接拒绝 |
| 存储 | 1GB | 819MB | 只存 2 个配置键，单键 ≤256KB / 8KB，合计 <264KB（约 0.03%） |

- KV 只保存 `config:sources` 与 `config:auth`；**文件内容绝不写入 KV**，走 WebDAV / R2 或本地分块目录
- 配置修改后最多 60 秒（缓存 TTL）在所有实例生效
- Cloudflare 不向 Worker 暴露账号级实时用量，因此采用「架构上限 + 单实例计数」双重保护；按上述设计实际用量远低于 80%

### 可选：绑定 R2

1. 创建存储桶，例如 `npx wrangler r2 bucket create vhostea-files`
2. 在 `wrangler.toml` 中配置绑定（默认已写好，绑定名 `BUCKET`）：

```toml
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "vhostea-files"
```

也可以在控制台：Pages 项目 → Settings → Bindings → Add → R2 bucket，变量名填 `BUCKET`。

R2 对象同样由后端代理读取和写入，不需要给桶配置公开访问域名。

---

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `AUTH_USER` | 否 | 登录账号，默认 `admin`；系统不存在其它账号 |
| `AUTH_PASSWORD` | 二选一 | 明文密码，至少 10 位（简单场景；网页改密后以 KV 为准） |
| `AUTH_PASSWORD_HASH` | 二选一 | `pbkdf2_sha256$100000$salt$hash`，优先于明文；`install.sh` 会自动生成 |
| `SESSION_SECRET` | 是 | Cookie 签名密钥，至少 16 字符，建议 64 位随机串 |
| `SESSION_TTL_HOURS` | 否 | 会话有效期（小时），默认 12，最大 720 |
| `FILE_SOURCES` | 否 | 文件源 JSON 数组；绑定 KV 后以 KV 为准 |

以下变量只对独立服务器（`node server/index.mjs`）生效，Cloudflare Pages 会忽略：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `PORT` | 否 | 监听端口，默认 `28090` |
| `HOST` | 否 | 监听地址，默认 `0.0.0.0` |
| `TLS` | 否 | `auto`（默认）/ `on` / `off`，控制是否启用 HTTPS 加密收发 |
| `TLS_CERT` / `TLS_KEY` | 否 | 已有证书与私钥的 PEM 路径；不填则自动生成自签证书到 `server/certs/` |
| `TLS_SAN` | 否 | 自签证书的 SAN，默认 `DNS:localhost,IP:127.0.0.1` |
| `UPLOAD_CHUNK_MB` | 否 | 断点续传分块大小（MB），默认 `32` |
| `MAX_UPLOAD_MB` | 否 | 单文件上传上限（MB），默认 `512000`（500GB） |
| `LARGE_UPLOAD_DIRECT_MB` | 否 | 超过该体积改用直连 http(s) 写入 WebDAV，默认 `1024` |
| `TRUST_PROXY` | 否 | 设为 `1` 时信任 `X-Forwarded-For`；仅部署在反向代理后启用，默认关闭 |

系统只认 `AUTH_USER` 这一个管理员账号；即使知道其它用户名也无法登录，写接口还会再次校验管理员会话。

---

## 文件源配置

### 通用字段

```json
{
  "id": "media",                  // 唯一标识，小写字母/数字/-/_，用于 URL
  "name": "素材库",                // 显示名称
  "type": "autoindex",            // autoindex | nginx-json | webdav | json | r2
  "baseUrl": "https://files.example.com/files",  // 目录根地址（r2 不需要），只保存在服务端
  "note": "家里的 NAS",            // 侧边栏备注，可选
  "writable": false,              // 可选，显式关闭写入（WebDAV / R2 默认允许）
  "auth": { "username": "reader", "password": "secret" },  // 可选，Basic 认证
  "headers": { "X-Auth-Token": "xxx" }                     // 可选，自定义请求头
}
```

`baseUrl` 指向的是「根目录」，之后的子目录、文件名都会拼在它后面（逐段 URL 编码）。`baseUrl`、认证信息和自定义请求头只存在于服务端，`/api/sources` 永远不会下发这些字段。

所有文件请求都由后端代理（`/api/raw?src=&path=`），不再提供 302 直连，因此浏览器无法得知源站域名、IP 或端口。旧配置里的 `mode`、`directThresholdMB`、`publicBase`、`download` 会被忽略。

### 可写范围

| 类型 | 浏览 / 预览 / 下载 | 上传、重命名、删除 | 新建文件夹 |
| --- | --- | --- | --- |
| `webdav` | 是 | 是（`PUT` / `DELETE` / `MOVE`） | 是（`MKCOL`） |
| `r2` | 是 | 是（绑定 `put` / `delete`，重命名为复制后删除） | 否（对象存储没有真实目录） |
| `autoindex` | 是 | 否 | 否 |
| `nginx-json` | 是 | 否 | 否 |
| `json` | 是 | 否 | 否 |

普通目录索引和自定义清单没有标准写协议，因此保持只读；需要上传时请把源切成 WebDAV，或直接使用 R2。也可以在任意 WebDAV / R2 源上设置 `"writable": false` 强制只读。

### 1. `autoindex`：HTML 目录索引（最常用）

适配 nginx、Apache、Caddy 等默认目录列表页，从 `<a href>` 里解析文件名，并尽量读取同行的大小与时间。

nginx 示例：

```nginx
location /files/ {
    alias /data/files/;
    autoindex on;
    charset utf-8;
}
```

Apache 需要 `Options +Indexes`。若目录列表被关闭，接口会返回 404 或解析出 0 个条目。

### 2. `nginx-json`：nginx JSON 索引（元数据最准）

```nginx
location /files/ {
    alias /data/files/;
    autoindex on;
    autoindex_format json;   # nginx 1.7.9+
}
```

返回 `[{ "name": "...", "type": "file|directory", "size": 123, "mtime": "..." }]`，尺寸和时间都是精确值。

### 3. `webdav`：WebDAV

使用 `PROPFIND`（`Depth: 1`）列目录，直接 `GET` 取文件。适用于 Nextcloud、Alist、nginx-dav-ext、群晖等。

- Nextcloud：`https://nas.example.com/remote.php/dav/files/<用户名>/<共享目录>`
- 建议配合「应用密码」，并在 `auth` 中填写
- 服务器需要允许 `PROPFIND`，并返回 `207 Multi-Status`

### 4. `json`：自定义清单接口

适合自己写一层目录 API（对象存储、数据库、私有协议都能接）。

请求：`GET {baseUrl}?path=/子目录`（若 `baseUrl` 含 `{path}` 占位符，则替换为编码后的路径，不带前导斜杠）

响应：

```json
{
  "items": [
    { "name": "docs", "type": "dir" },
    { "name": "报告.pdf", "type": "file", "size": 102400, "mtime": "2026-11-20T10:00:00Z", "url": "/files/报告.pdf" }
  ]
}
```

- 也接受顶层数组，或 `files` / `children` 字段
- `url` 可以是相对清单地址的路径，也可以是绝对地址；不填则用 `baseUrl + 路径` 拼接
- `mtime` 支持 ISO 字符串、秒/毫秒时间戳

### 5. `r2`：Cloudflare R2 存储桶

通过 Pages 的 R2 绑定直接读取，不需要把桶暴露到公网，也不需要 Access Key。

```json
{
  "id": "r2",
  "name": "R2 存储",
  "type": "r2",
  "binding": "BUCKET",            // wrangler.toml / 控制台里的绑定名
  "prefix": "public",             // 可选，只暴露桶里的某个前缀
  "note": "归档文件"
}
```

- 列目录用 `bucket.list({ prefix, delimiter: '/' })`，取文件用 `bucket.get(key)`
- `prefix` 会自动补 `/`，避免把 `public2/` 误当成 `public/` 的子目录
- 所有对象都由后端代理读取，不需要配置公开域名，也不会暴露桶的访问地址

---

## API

`/api/health`、`/api/capabilities`、`/api/login`、`/api/me`、`/api/sources`、`/api/list`、`/api/raw`、`/api/text` 无需登录；上传、重命名、删除、新建目录、管理文件源与改密需要管理员会话 Cookie。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/capabilities` | 服务器能力：是否支持断点续传、分块大小、上传上限（独立服务器 500GB / Pages 95MB）、是否 TLS |
| `POST /api/login` | `{username,password}`，成功后下发 Cookie |
| `POST /api/logout` | 清除会话 |
| `GET /api/me` | 登录状态、管理员账号、是否可写、是否绑定 KV |
| `GET /api/sources` | 可访问的文件源（仅名称/类型/备注，不含地址和凭据） |
| `GET /api/list?src=&path=` | 列目录 |
| `GET /api/raw?src=&path=&dl=1` | 统一代理文件，支持 Range / HEAD，永不返回源站地址 |
| `GET /api/text?src=&path=` | 文本预览（最多 256 KB） |
| `PUT /api/upload?src=&path=` | 管理员整文件上传/覆盖（Pages 95MB；独立服务器 128MB，大文件用分块会话） |
| `POST /api/upload/session` | 创建或复用断点续传会话 `{src,path,size,mtime,name}`（独立服务器） |
| `GET /api/upload/session?id=` | 查询会话当前已上传的 `offset`（独立服务器） |
| `PATCH /api/upload/session?id=&offset=` | 追加一个分块，请求体为原始字节（独立服务器） |
| `POST /api/upload/session/complete?id=` | 合并分块并写入文件源（独立服务器） |
| `DELETE /api/upload/session?id=` | 放弃上传并清理临时文件（独立服务器） |
| `POST /api/mkdir` | 管理员新建目录 `{src,path}`，仅 WebDAV |
| `POST /api/rename` | 管理员重命名 `{src,from,to}` |
| `POST /api/delete` | 管理员删除文件 `{src,path}` |
| `GET /api/admin/sources` | 读取完整文件源配置（含凭据）与类型列表；仅管理员 |
| `POST /api/admin/sources` | 保存文件源（仅管理员，需 `X-Requested-With: vhostea`，需 KV） |
| `POST /api/admin/test` | 用当前表单值试连，返回条目数与样例；仅管理员 |
| `POST /api/admin/password` | 修改唯一管理员密码 `{currentPassword,newPassword}`；需 KV，成功后旧会话全部失效 |

写接口都需要唯一管理员会话与 `X-Requested-With: vhostea`，未登录一律 401。

---

## 目录结构

```
vhostea/
├── functions/
│   ├── api/[[path]].js      # 唯一入口：路由、鉴权、参数校验
│   └── _lib/
│       ├── auth.js          # PBKDF2、会话签名、改密、限流
│       ├── kv.js            # KV 用量守卫：缓存、单键上限、80% 写入阈值
│       ├── http.js          # JSON 响应与 HttpError
│       ├── sources.js       # 5 种文件源适配器 + 配置读写 + R2/WebDAV 写操作
│       └── proxy.js         # 统一后端代理、Range、危险类型处理
├── server/
│   ├── index.mjs            # 独立服务器：28090 端口、TLS 加密收发、断点续传
│   ├── upload-store.mjs     # 上传分块的临时存储与续传索引
│   └── install.sh           # 安装脚本：生成配置、密钥，可选安装 systemd 服务
├── public/
│   ├── index.html           # 登录页 + 主界面
│   ├── app.js               # 前端逻辑
│   ├── style.css            # 设计系统、深浅色、响应式
│   ├── favicon.svg
│   ├── _headers             # 静态资源安全响应头
│   └── _routes.json         # 只有 /api/* 走 Functions
├── scripts/                 # 口令哈希、密钥生成
├── tests/                   # mock 文件源 + 端到端冒烟测试
├── wrangler.toml
└── .dev.vars.example
```

---

## 测试

仓库自带一个「别的服务器」模拟器和端到端测试：

```bash
# 终端 1
node tests/mock-origin.mjs

# 终端 2（本地 R2 需要先按上面的命令放入对象）
npx wrangler pages dev --kv=KV

# 终端 3
npm test
```

覆盖唯一管理员登录、拒绝访客账号、改密参数校验、五种文件源同时加载、源站地址不外泄、统一代理下载、Range、416、路径穿越、强制下载、文本预览、R2 列表/读取、WebDAV 与 R2 上传/重命名/删除/新建目录、管理接口与 CSRF 等检查。

---

## 安全说明

- 只存在唯一管理员账号；没有访客、用户表或目录级权限
- 旧版本签发过的访客会话在升级后会自动失效，不会被当成管理员
- 管理员可在网页里自行改密；密码以 PBKDF2-SHA256（10 万次迭代）哈希保存在 KV，改密后旧会话最多 60 秒内全部失效
- 修改 `SESSION_SECRET` 会让所有已登录会话立即失效，可用来「一键下线」
- KV 只保存配置，不保存文件内容；读取有 60 秒缓存，写入达到免费额度 80% 时直接拒绝
- 防暴力破解：失败后随机延迟 250–600ms；IP 连续失败 5 次锁定 5 分钟，之后 10/20/40… 分钟逐级翻倍；同一账号跨 IP 失败 30 次也会锁定。独立服务器按真实 socket IP 计数，客户端伪造 `X-Forwarded-For` / `CF-Connecting-IP` 无效（仅 `TRUST_PROXY=1` 信任代理头）
- 限流保存在单个实例内存里，属于尽力而为；Cloudflare 多实例部署时各自计数，建议再叠加 WAF / Rate Limiting 规则
- 500GB 是直连 Node 服务器的单文件上限；经 Pages 代理时受 Pages 请求体限制（约 95MB），且合并阶段速率为后端到 WebDAV 的链路速度
- 所有文件都经后端代理，源站地址、端口、认证信息只存在于服务端配置中，浏览器只能看到 `/api/raw?src=...` 形式
- R2 绑定只存在于服务端，对象完全不经公网暴露
- 若把 `baseUrl` 指向内网地址，Cloudflare 边缘节点通常无法访问；如需访问内网，请用公网可达的反向代理或 Cloudflare Tunnel
- 面向公网时建议再叠加一层 Cloudflare Access / WAF，并把 `SESSION_SECRET`、密码放进 Secret 而不是明文变量

---

## 常见问题

**`/api/list` 返回 502「无法连接文件源」**
检查 `baseUrl` 是否可从公网访问、是否要求 Basic 认证、是否只允许特定 UA。Cloudflare 无法访问 `127.0.0.1`、`192.168.x.x` 这类地址。

**目录能打开但列表为空**
`autoindex` 需要目录列表页真的输出了 `<a href>`；部分反代会改写或关闭目录列表。可以先用 `nginx-json` 或 `json` 类型。

**大文件下载速度慢**
所有文件都经后端代理，这是为了不暴露源站地址与端口；速度受后端到源站的链路影响。可以给后端换更近的出口，或在独立服务器上使用更好的带宽。

**R2 大文件返回 500**
先确认 Pages 项目里绑定了对应名称的 R2 桶（默认 `BUCKET`）。R2 对象同样由后端代理，无需公开域名。

**中文文件名乱码**
源站目录页需要 `charset utf-8`；下载时的文件名由我们生成的 `Content-Disposition` 决定，一般不受影响。

**网页里改了文件源，但没生效**
没绑定 KV 时保存按钮是禁用的，只能改 `FILE_SOURCES` 后重新部署；绑定 KV 后以 KV 为准，环境变量会被忽略。

**忘记管理员密码了**
密码记录只占一个 KV 键 `config:auth`，删除它就会回退到 `AUTH_PASSWORD` / `AUTH_PASSWORD_HASH`：

- 独立服务器：删除 `data/kv.json` 里的 `config:auth` 字段，再运行 `bash server/install.sh` 重设密码（或直接重跑安装脚本，它会自动清理该字段）
- Cloudflare：在 KV 命名空间中删除 `config:auth` 键，然后用 `AUTH_PASSWORD` 登录，并在网页里设置新密码

**想加更多用户 / 目录级权限**
当前设计只允许一个管理员账号，且没有目录级权限；这是为了避免出现额外的可访问账号。

---

## 已知边界

- 写入只支持 WebDAV 与 R2；普通目录索引和自定义 JSON 清单无法上传
- Cloudflare Pages 代理下单次上传上限 95MB；直连 Node 服务器单文件可达 500GB（分块续传，最终写入 WebDAV，实际还受上游与磁盘空间限制）
- 目录删除、批量移动尚未提供；目前支持文件级重命名与删除
- 单账号（唯一管理员）；没有分享链接、有效期、访问日志
- 预览格式受浏览器能力限制（如 `.mkv`、`.heic` 在部分浏览器无法播放）
- 文本预览固定读取前 256 KB
