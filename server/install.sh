#!/usr/bin/env bash
# vhostea 独立服务器安装脚本
# 用法：
#   bash server/install.sh                    交互设置管理员密码，生成 .dev.vars 和数据目录
#   bash server/install.sh --password 你的密码  非交互指定管理员密码（至少 10 位）
#   bash server/install.sh --systemd          额外安装 systemd 服务（需要 root）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SERVICE_NAME="vhostea"
ENV_FILE="$ROOT/.dev.vars"

say() { printf '%s\n' "$*"; }
die() { printf '错误：%s\n' "$*" >&2; exit 1; }

INSTALL_SYSTEMD=0
PASSWORD_ARG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --password) PASSWORD_ARG="${2:-}"; shift 2 ;;
    --password=*) PASSWORD_ARG="${1#*=}"; shift ;;
    --systemd) INSTALL_SYSTEMD=1; shift ;;
    *) die "未知参数：$1（可用：--password <密码>、--systemd）" ;;
  esac
done

command -v node >/dev/null 2>&1 || die "未找到 Node.js，请先安装 Node.js 18+"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || die "Node.js 版本过低：$(node -v)，需要 18+"

if ! command -v openssl >/dev/null 2>&1; then
  say "提示：未找到 openssl，TLS=auto 时会回退到 HTTP；建议安装 openssl 或配置 TLS_CERT/TLS_KEY。"
fi

# 管理员密码：--password > AUTH_PASSWORD > 交互输入 > 自动生成
PASSWORD="${PASSWORD_ARG:-${AUTH_PASSWORD:-}}"
GENERATED_PASSWORD=0
if [ -z "$PASSWORD" ] && [ -t 0 ]; then
  while true; do
    read -r -s -p "设置管理员密码（至少 10 位，直接回车自动生成）: " PASSWORD
    printf '\n'
    if [ -z "$PASSWORD" ]; then
      PASSWORD="$(node -e 'process.stdout.write(require("crypto").randomBytes(15).toString("base64url"))')"
      GENERATED_PASSWORD=1
      break
    fi
    [ "${#PASSWORD}" -ge 10 ] && break
    say "密码太短，至少 10 位。"
  done
elif [ -z "$PASSWORD" ]; then
  PASSWORD="$(node -e 'process.stdout.write(require("crypto").randomBytes(15).toString("base64url"))')"
  GENERATED_PASSWORD=1
fi
[ "${#PASSWORD}" -ge 10 ] || die "管理员密码至少 10 位"

# 文件源配置（可选，之后也可以在网页里管理）
FILE_SOURCES_JSON="${FILE_SOURCES:-}"
if [ -z "$FILE_SOURCES_JSON" ] && [ -t 0 ]; then
  say "可粘贴文件源 JSON 数组（直接回车留空，之后在网页里添加）："
  read -r FILE_SOURCES_JSON || FILE_SOURCES_JSON=""
fi

# 保留旧的会话密钥，避免升级安装后所有人被强制下线
EXISTING_SECRET=""
if [ -f "$ENV_FILE" ]; then
  EXISTING_SECRET="$(sed -n 's/^SESSION_SECRET=//p' "$ENV_FILE" | head -n 1)"
  cp "$ENV_FILE" "$ENV_FILE.bak"
  say "已备份旧配置到 $ENV_FILE.bak"
fi

if [ -n "$EXISTING_SECRET" ]; then
  SESSION_SECRET="$EXISTING_SECRET"
else
  SESSION_SECRET="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
fi

PORT="${PORT:-28090}"
TLS="${TLS:-auto}"

# 只保存 PBKDF2 哈希，不把明文密码写进配置文件
PASSWORD_HASH="$(node -e '
const crypto = require("crypto");
const password = process.argv[1];
const salt = crypto.randomBytes(16);
const bits = crypto.pbkdf2Sync(password, salt, 100000, 32, "sha256");
const b64 = (buf) => buf.toString("base64url");
process.stdout.write(`pbkdf2_sha256$100000$${b64(salt)}$${b64(bits)}`);
' "$PASSWORD")"

umask 077
{
  printf 'AUTH_USER=admin\n'
  printf '# 密码以 PBKDF2 哈希保存；也可在网页右上角钥匙按钮中修改\n'
  printf 'AUTH_PASSWORD_HASH=%s\n' "$PASSWORD_HASH"
  printf 'SESSION_SECRET=%s\n' "$SESSION_SECRET"
  printf 'SESSION_TTL_HOURS=12\n'
  printf 'FILE_SOURCES=%s\n' "$FILE_SOURCES_JSON"
  printf 'PORT=%s\n' "$PORT"
  printf 'TLS=%s\n' "$TLS"
  printf '# 直连服务器单文件上限 500GB，分块 32MB；Cloudflare Pages 代理仍受 Pages 限制\n'
  printf 'MAX_UPLOAD_MB=512000\n'
  printf 'UPLOAD_CHUNK_MB=32\n'
  printf '# 部署在 nginx / Caddy 等反向代理后，才把下面一行改成 1\n'
  printf '# TRUST_PROXY=1\n'
} > "$ENV_FILE"
chmod 600 "$ENV_FILE"
mkdir -p "$ROOT/data"

# 如果之前在网页里改过密码，KV 中的 config:auth 会覆盖 .dev.vars；
# 重新安装时清掉它，确保本次设置的密码立即生效（保留文件源配置）。
if [ -f "$ROOT/data/kv.json" ]; then
  node -e '
const fs = require("fs");
const file = process.argv[1];
try {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (data && data["config:auth"]) {
    delete data["config:auth"];
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    console.log("已清除旧的 KV 密码记录，本次设置的密码将生效");
  }
} catch { /* 忽略损坏的本地 KV */ }
' "$ROOT/data/kv.json"
fi

say ""
say "已写入配置：$ENV_FILE"
say "管理员账号：admin"
if [ "$GENERATED_PASSWORD" = "1" ]; then
  say "自动生成的管理员密码：$PASSWORD"
  say "（只显示这一次，请立即保存；之后可在网页右上角钥匙按钮修改）"
else
  say "管理员密码：已按你设置的密码保存为 PBKDF2 哈希"
fi
say "监听端口：$PORT"
say "单文件上限：500GB（32MB 分块断点续传；Cloudflare Pages 代理仍按 Pages 限制）"
say "防暴力破解：失败延迟 + 按 IP / 账号逐级锁定"
say "加密收发：$TLS（auto 会自动生成自签证书，off 为 HTTP 明文）"
say "KV 用量：只保存配置（单键 ≤256KB），不保存文件内容；写入量受 80% 免费额度保护"

if [ "$INSTALL_SYSTEMD" = "1" ]; then
  [ "$(id -u)" = "0" ] || die "安装 systemd 服务需要 root 权限"
  NODE_BIN="$(command -v node)"
  cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=vhostea file server
After=network.target

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart=$NODE_BIN $ROOT/server/index.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now "$SERVICE_NAME"
  say ""
  say "systemd 服务已安装并启动：systemctl status $SERVICE_NAME"
  say "访问：https://<服务器地址>:$PORT"
else
  say ""
  say "前台启动：npm run serve"
  say "后台常驻：nohup npm run serve > vhostea.log 2>&1 &"
  say "安装为 systemd 服务：sudo bash server/install.sh --systemd"
fi
