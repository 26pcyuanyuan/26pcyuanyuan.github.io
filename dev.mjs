#!/usr/bin/env node
/**
 * ==========================================================================
 * 黑洞手记 · 本地预览服务器
 * ==========================================================================
 *   npm run dev              → http://localhost:4321
 *   node dev.mjs --port 8080 → 换端口
 *
 * 做的事：起一个静态服务器 + 监听 src/ 和 site.config.json，
 * 一改就自动重新构建，浏览器自动刷新（不用手动按 F5）。
 * Ctrl+C 退出。
 */

import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, watch, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const portIdx = argv.indexOf('--port');
const PORT = portIdx !== -1 && argv[portIdx + 1] ? Number(argv[portIdx + 1]) : 4321;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let BUILD_STAMP = String(Date.now());
let building = false;
let pending = false;

/* 给 deploy.mjs 看的「预览还开着」标记：两个进程不能同时构建同一个输出目录。 */
const LOCK = join(ROOT, '.tmp', 'dev.lock');
function writeLock() {
  try {
    mkdirSync(join(ROOT, '.tmp'), { recursive: true });
    writeFileSync(LOCK, JSON.stringify({ pid: process.pid, port: PORT }), 'utf8');
  } catch { /* 写不了也不影响预览 */ }
}
function removeLock() {
  try {
    const d = JSON.parse(readFileSync(LOCK, 'utf8'));
    if (d.pid === process.pid) rmSync(LOCK, { force: true });
  } catch { /* 没有或已删 */ }
}
process.on('exit', removeLock);

function runBuild() {
  building = true;
  // 本地预览一定带上草稿：写的时候就要看得见。
  // 正式发布（deploy.mjs）不加 --drafts，所以 draft: true 的文章永远不会上线。
  const r = spawnSync(process.execPath, [join(ROOT, 'build.mjs'), '--dev', '--drafts'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  building = false;
  if (r.status === 0) {
    BUILD_STAMP = String(Date.now());
  } else {
    console.error('\x1b[31m× 构建失败，改好之后会自动重试\x1b[0m');
  }
  if (pending) { pending = false; scheduleBuild(); }
}

let timer = null;
function scheduleBuild() {
  if (building) { pending = true; return; }
  clearTimeout(timer);
  timer = setTimeout(runBuild, 220);
}

/* ------------------------------------------------------------------ 服务器 */
const server = createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);

    if (urlPath === '/__build') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end(BUILD_STAMP);
      return;
    }

    let rel = normalize(urlPath).replace(/^([/\\])+/, '');
    let full = resolve(ROOT, rel);
    if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }

    if (existsSync(full) && statSync(full).isDirectory()) full = join(full, 'index.html');
    if (!existsSync(full) || statSync(full).isDirectory()) {
      // 交给 404 页面
      const nf = join(ROOT, '404.html');
      res.writeHead(404, { 'Content-Type': MIME['.html'] });
      res.end(existsSync(nf) ? readFileSync(nf) : '404 Not Found');
      return;
    }

    const ext = extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(readFileSync(full));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('服务器错误: ' + err.message);
  }
});

/* ------------------------------------------------------------------ 监听 */
const targets = [join(ROOT, 'src'), join(ROOT, 'site.config.json')];
for (const t of targets) {
  if (!existsSync(t)) continue;
  watch(t, { recursive: true }, (_event, filename) => {
    if (!filename) return scheduleBuild();
    // 忽略构建产物被复制进 assets 的那两个文件引发的回环
    if (/assets[\\/](style\.css|app\.js)$/.test(filename)) return;
    scheduleBuild();
  });
}

/* ------------------------------------------------------------------ 启动 */
console.log('\x1b[33m先构建一次…\x1b[0m');
runBuild();

server.listen(PORT, () => {
  writeLock();
  const line = `http://localhost:${PORT}/`;
  console.log('');
  console.log('  \x1b[32m✔ 黑洞手记已在本地运行\x1b[0m');
  console.log(`  \x1b[36m${line}\x1b[0m   ← 在浏览器打开这个地址`);
  console.log('');
  console.log('  写文章:  npm run new -- "文章标题"');
  console.log('  改 src/ 里的任何文件都会自动重建 + 自动刷新浏览器');
  console.log('  按 Ctrl+C 停止');
  console.log('');
});

process.on('SIGINT', () => {
  console.log('\n已停止本地服务器。');
  process.exit(0);
});
