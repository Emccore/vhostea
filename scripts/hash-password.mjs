#!/usr/bin/env node
// 生成与 Worker 端一致的 PBKDF2-SHA256 口令哈希
// 用法：node scripts/hash-password.mjs '你的密码'
import { pbkdf2Sync, randomBytes } from 'node:crypto';

const password = process.argv[2] || process.env.AUTH_PASSWORD;
if (!password) {
  console.error('用法：node scripts/hash-password.mjs <密码>');
  process.exit(1);
}
if (password.length < 10) {
  console.error('密码至少 10 位');
  process.exit(1);
}

const iterations = 100000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

console.log(`pbkdf2_sha256$${iterations}$${b64url(salt)}$${b64url(hash)}`);
