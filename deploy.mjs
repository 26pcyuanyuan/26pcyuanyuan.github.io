#!/usr/bin/env node
/**
 * ==========================================================================
 * 黑洞手记 · 发布到 GitHub Pages
 * ==========================================================================
 *   npm run deploy                     构建 + 提交 + 推送（第一次会引导你）
 *   npm run deploy -- --dry            只看会做什么，不推送
 *   npm run deploy -- --repo <url>     第一次用：顺手把 origin 设好
 *   npm run deploy -- --msg "更新文章"  自定义提交说明
 *   npm run deploy -- --create         装了 GitHub CLI 时：自动建仓 + 自动开 Pages
 *
 * 它会自动判断你的 Pages 网址，并把 baseUrl 写回 site.config.json：
 *   用户名页  https://<你>.github.io/            → baseUrl "/"
 *   项目页    https://<你>.github.io/<repo>/     → baseUrl "/<repo>/"
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, openSync, closeSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const CFG_PATH = join(ROOT, 'site.config.json');

const argv = process.argv.slice(2);
const FLAGS = new Set(argv.filter((a) => a.startsWith('--')));
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null;
};

const DRY = FLAGS.has('--dry');
const GREEN = '\x1b[32m', YELLOW = '\x1b[33m', RED = '\x1b[31m', CYAN = '\x1b[36m', DIM = '\x1b[2m', OFF = '\x1b[0m';
const say = (...a) => console.log(...a);
const step = (s) => say(`\n${CYAN}▸ ${s}${OFF}`);
const ok = (s) => say(`  ${GREEN}✔${OFF} ${s}`);
const warn = (s) => say(`  ${YELLOW}!${OFF} ${s}`);
const die = (s) => { say(`  ${RED}×${OFF} ${s}`); process.exit(1); };

/* ------------------------------------------------------------------ git */
// 取 git 的输出。不用 stdio:'pipe' —— 受限环境（沙箱/受限终端）下子进程开不了
// 命名管道会直接 EPERM；改成重定向到 .tmp/ 里的临时文件再读回来，哪儿都能跑。
const TMP = join(ROOT, '.tmp');
function gitOut(args) {
  const file = join(TMP, `gitout-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  let fd = -1;
  try {
    mkdirSync(TMP, { recursive: true });
    fd = openSync(file, 'w+');
    const r = spawnSync('git', args, { cwd: ROOT, stdio: ['ignore', fd, fd] });
    if (r.error || r.status !== 0) return '';
    return readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  } finally {
    if (fd !== -1) { try { closeSync(fd); } catch { /* 已关 */ } }
    try { rmSync(file, { force: true }); } catch { /* 已删 */ }
  }
}
// 动作类命令：输出直接打到终端，失败就停
function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  if (r.error) die(`git 执行失败: ${r.error.message}`);
  if (r.status !== 0) process.exit(r.status || 1);
}
const gitCap = gitOut;
const has = (cmd) => {
  const r = spawnSync(cmd, ['--version'], { cwd: ROOT, stdio: 'ignore', shell: true });
  return !r.error && r.status === 0;
};

/* ------------------------------------------------------- 解析 GitHub 仓库 */
function parseRemote(url) {
  const m = /github\.com[:/]([^/\s]+)\/([^/\s#?]+)/i.exec(url || '');
  if (!m) return null;
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, '');
  const isUserPage = repo.toLowerCase() === `${owner.toLowerCase()}.github.io`;
  return {
    owner,
    repo,
    isUserPage,
    baseUrl: isUserPage ? '/' : `/${repo}/`,
    siteUrl: isUserPage ? `https://${owner}.github.io` : `https://${owner}.github.io/${repo}`,
  };
}

/* ------------------------------------------------------------ 体积统计 */
const SKIP = new Set(['.git', 'node_modules', '.tmp']);
function walk(dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else acc.push({ p, size: statSync(p).size });
  }
  return acc;
}
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

/* ================================================================== 主流程 */
say(`${YELLOW}黑洞手记 · 发布${OFF}`);

/* 0. 确认 git 身份 */
const name = gitCap(['config', 'user.name']) || '';
const mail = gitCap(['config', 'user.email']) || '';
if (!name || !mail) {
  warn('git 还没配置身份，提交会失败。先跑：');
  say('      git config --global user.name "你的名字"');
  say('      git config --global user.email "you@example.com"');
  process.exit(1);
}
ok(`git 身份: ${name} <${mail}>`);

/* 0.5 本地预览还开着的话先停掉：dev（带草稿）和 deploy（不带草稿）写的是同一个输出目录 */
const DEV_LOCK = join(ROOT, '.tmp', 'dev.lock');
if (existsSync(DEV_LOCK) && !FLAGS.has('--allow-dev')) {
  let info = null;
  try { info = JSON.parse(readFileSync(DEV_LOCK, 'utf8')); } catch { /* 损坏的锁当没有 */ }
  let alive = false;
  if (info && info.pid) { try { process.kill(info.pid, 0); alive = true; } catch { /* 进程已不在 */ } }
  if (alive) {
    say(`  ${RED}×${OFF} 本地预览还开着（${CYAN}http://localhost:${info.port}/${OFF}，pid ${info.pid}）。`);
    say(`    预览和发布会把文件写进同一个目录，一起跑可能把草稿页带进上线版本。`);
    say(`    请到跑 ${CYAN}npm run dev${OFF} 的那个终端按 ${YELLOW}Ctrl+C${OFF} 停掉它，再重新运行发布。`);
    say(`    ${DIM}（确定不会冲突的话可以加 --allow-dev 跳过这条检查）${OFF}`);
    process.exit(1);
  }
  try { rmSync(DEV_LOCK, { force: true }); } catch { /* 清掉过期锁 */ }
}

/* 1. 仓库初始化 */
if (!existsSync(join(ROOT, '.git'))) {
  step('初始化 git 仓库');
  if (DRY) warn('（--dry：跳过）');
  else { git(['init', '-b', 'main']); ok('git init -b main'); }
} else {
  ok('已是 git 仓库');
}

/* 2. remote */
let remote = opt('repo');
if (remote && !DRY) {
  const existing = gitCap(['remote']);
  if (existing.split(/\s+/).includes('origin')) git(['remote', 'set-url', 'origin', remote]);
  else git(['remote', 'add', 'origin', remote]);
  ok(`origin → ${remote}`);
}
if (!remote) remote = gitCap(['remote', 'get-url', 'origin']);

const gh = parseRemote(remote);
if (!gh) {
  say('');
  warn('还没有 GitHub 仓库地址。二选一：');
  say('');
  say(`  ${CYAN}A. 手动建（最稳）${OFF}`);
  say('     1) 打开 https://github.com/new');
  say(`     2) Repository name 填 ${YELLOW}blackhole-notes${OFF}（或任何你喜欢的名字）`);
  say('     3) 选 Public，不要勾 README / .gitignore / license');
  say('     4) 点 Create repository');
  say('     5) 回到这里跑：');
  say(`        ${GREEN}npm run deploy -- --repo https://github.com/<你的用户名>/blackhole-notes.git${OFF}`);
  say('');
  if (has('gh')) {
    say(`  ${CYAN}B. 用 GitHub CLI 自动建${OFF}`);
    say(`        ${GREEN}gh auth login${OFF}   （第一次需要登录）`);
    say(`        ${GREEN}npm run deploy -- --create${OFF}`);
  } else {
    say(`  ${DIM}B. 想用命令全自动？先装 GitHub CLI:${OFF}`);
    say(`        ${GREEN}winget install --id GitHub.cli${OFF}`);
    say(`     ${DIM}装完重开终端，gh auth login，再 npm run deploy -- --create${OFF}`);
  }
  say('');
  process.exit(0);
}

say(`  ${DIM}Pages 类型: ${gh.isUserPage ? '用户名页' : '项目页'}${OFF}`);
ok(`origin → ${remote}`);
say(`  ${DIM}网址将是: ${CYAN}${gh.siteUrl}/${OFF}`);

/* 3. --create：用 gh 建仓 */
if (FLAGS.has('--create')) {
  if (!has('gh')) die('没找到 gh 命令。先跑: winget install --id GitHub.cli');
  step('用 GitHub CLI 创建仓库');
  if (DRY) warn('（--dry：跳过）');
  else {
    const r = spawnSync('gh', ['repo', 'create', gh.repo, '--public', '--source=.', '--remote=origin', '--push'],
      { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) warn('仓库可能已存在，继续往下走');
  }
}

/* 4. 把 baseUrl / siteUrl 写回配置 */
const cfg = JSON.parse(readFileSync(CFG_PATH, 'utf8'));
if (cfg.baseUrl !== gh.baseUrl || cfg.siteUrl !== gh.siteUrl + '/') {
  step('同步 site.config.json');
  if (DRY) {
    warn(`（--dry：将把 baseUrl 改成 "${gh.baseUrl}"，siteUrl 改成 "${gh.siteUrl}/"）`);
  } else {
    cfg.baseUrl = gh.baseUrl;
    cfg.siteUrl = gh.siteUrl + '/';
    writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    ok(`baseUrl = ${gh.baseUrl}`);
    ok(`siteUrl = ${cfg.siteUrl}`);
  }
}

/* 5. 构建 */
step('构建站点');
const b = spawnSync(process.execPath, [join(ROOT, 'build.mjs'), '--base', gh.baseUrl], { cwd: ROOT, stdio: 'inherit' });
if (b.status !== 0) die('构建失败，先修好再发布');

/* 6. 体积提醒 */
const files = walk(ROOT);
const total = files.reduce((s, f) => s + f.size, 0);
const big = files.filter((f) => f.size > 2 * 1048576).sort((a, b) => b.size - a.size).slice(0, 6);
say(`  ${DIM}待推送体积约 ${mb(total)}${OFF}`);
if (big.length) {
  say(`  ${DIM}最大的几个文件:${OFF}`);
  for (const f of big) say(`    ${DIM}${mb(f.size).padStart(9)}  ${relative(ROOT, f.p)}${OFF}`);
}
if (total > 40 * 1048576) {
  warn('仓库偏大（主要是背景视频）。推送会慢，GitHub Pages 访问也会慢。');
  say(`    ${DIM}想瘦身：把 site.config.json 的 background.sources 换成小体积的 bg-m.mp4，`);
  say(`    ${DIM}然后 git rm --cached assets/bg.mp4 assets/bg.webm 再提交。${OFF}`);
}

if (DRY) {
  say(`\n${YELLOW}--dry 结束，没有提交也没有推送。${OFF}\n`);
  process.exit(0);
}

/* 7. 提交 + 推送 */
step('提交并推送');
git(['add', '-A']);
const status = gitCap(['status', '--porcelain']);
if (!status) {
  ok('没有变化，跳过提交');
} else {
  const msg = opt('msg') || `blog: 更新 ${new Date().toISOString().slice(0, 10)}`;
  const c = spawnSync('git', ['commit', '-m', msg], { cwd: ROOT, stdio: 'inherit' });
  if (c.status !== 0) die('提交失败');
  ok(`已提交: ${msg}`);
}

const branch = gitCap(['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
say(`  ${DIM}git push -u origin ${branch}${OFF}`);
const p = spawnSync('git', ['push', '-u', 'origin', branch], { cwd: ROOT, stdio: 'inherit' });
if (p.status !== 0) {
  say('');
  warn('推送失败，常见原因：');
  say('    · 没登录 GitHub —— 第一次推送时 Windows 会弹浏览器让你授权，别关掉');
  say('    · 仓库不存在 —— 先去 https://github.com/new 建一个');
  say('    · 网络问题 —— 挂代理后重试: git config --global http.proxy http://127.0.0.1:7890');
  process.exit(1);
}
ok(`已推送到 origin/${branch}`);

/* 8. 开启 Pages */
step('开启 GitHub Pages');
if (FLAGS.has('--create') && has('gh')) {
  const r1 = spawnSync('gh', ['api', '-X', 'POST', `repos/${gh.owner}/${gh.repo}/pages`,
    '-f', `source[branch]=${branch}`, '-f', 'source[path]=/'], { cwd: ROOT, stdio: 'ignore' });
  const r2 = r1.status === 0 ? r1 : spawnSync('gh', ['api', '-X', 'PUT', `repos/${gh.owner}/${gh.repo}/pages`,
    '-f', `source[branch]=${branch}`, '-f', 'source[path]=/'], { cwd: ROOT, stdio: 'ignore' });
  if (r2.status === 0) ok('已自动开启 Pages（分支部署，根目录）');
  else warn('自动开启失败，请按下面手动开一次');
}
say(`  1) 打开 ${CYAN}https://github.com/${gh.owner}/${gh.repo}/settings/pages${OFF}`);
say(`  2) Build and deployment → Source 选 ${YELLOW}Deploy from a branch${OFF}`);
say(`  3) Branch 选 ${YELLOW}${branch}${OFF}，目录选 ${YELLOW}/ (root)${OFF}，点 Save`);
say(`  4) 等 1–2 分钟，然后访问：`);
say(`\n     ${GREEN}${CYAN}${gh.siteUrl}/${OFF}`);
say(`\n  ${DIM}以后写完文章，只要再跑一次 ${GREEN}npm run deploy${OFF}${DIM} 就会自动更新。${OFF}\n`);
