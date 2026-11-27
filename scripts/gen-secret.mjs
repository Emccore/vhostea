#!/usr/bin/env node
// 生成 SESSION_SECRET
import { randomBytes } from 'node:crypto';

console.log(randomBytes(32).toString('hex'));
