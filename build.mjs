#!/usr/bin/env node
/**
 * ==========================================================================
 * 黑洞手记 · 构建脚本
 * ==========================================================================
 * 用法：
 *   node build.mjs                     构建全站（跳过 draft: true 的文章）
 *   node build.mjs --drafts            连草稿一起构建
 *   node build.mjs --base /blog/       指定部署子路径（GitHub 项目页需要）
 *   node build.mjs --dev               构建并注入自动刷新脚本（给 dev.mjs 用）
 *   node build.mjs new "文章标题"       新建一篇文章
 *   node build.mjs new "标题" --slug hello --tags 前端,随笔 --draft
 *
 * 输入：site.config.json + src/posts/*.md + src/about.md + src/style.css + src/app.js
 * 输出：index.html, posts/*, archive/, about/, 404.html, rss.xml, sitemap.xml, assets/style.css, assets/app.js
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync, cpSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');
const POSTS_DIR = join(SRC, 'posts');

/* ---------------------------------------------------------------- 命令行 */
const argv = process.argv.slice(2);
const CMD = argv[0] === 'new' ? 'new' : 'build';
const FLAGS = new Set(argv.filter((a) => a.startsWith('--')));
const POSITIONAL = argv.filter((a) => !a.startsWith('--') && a !== 'new');

function flagValue(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
}

const INCLUDE_DRAFTS = FLAGS.has('--drafts');
const IS_DEV = FLAGS.has('--dev');

/* ---------------------------------------------------------------- 配置 */
const CFG = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const BASE = (() => {
  const b = flagValue('base', CFG.baseUrl || '/');
  return b.endsWith('/') ? b : b + '/';
})();
const SITE = (CFG.siteUrl || '').replace(/\/$/, '');

const u = (p) => BASE.replace(/\/$/, '') + (p.startsWith('/') ? p : '/' + p);
const abs = (p) => SITE + (p.startsWith('/') ? p : '/' + p);

marked.setOptions({ gfm: true, breaks: false });

/* ================================================================ 小工具 */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const stripTags = (s) =>
  String(s ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();

function slugify(s) {
  const out = String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w\u4e00-\u9fff\-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return out || 'post';
}

/** 2026-11-02 -> 2026 · 11 · 02 */
const fmtDots = (d) => (d || '').split('-').join(' · ');
/** 2026-11-02 -> 2026年11月2日 */
const fmtCn = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : d || '';
};
const rfc822 = (d) => new Date(d + 'T00:00:00').toUTCString();
const today = () => {
  const n = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
};

/* ------------------------------------------------------- front-matter 解析 */
function scalar(v) {
  const s = String(v).trim();
  if (/^(".*"|'.*')$/s.test(s)) return s.slice(1, -1);
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~' || s === '') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

/** 只支持博客需要的 YAML 子集：标量、行内数组 [a, b]、块数组 - a */
function parseSimpleYaml(src) {
  const out = {};
  let curKey = null;
  for (const line of String(src).split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && curKey) {
      if (!Array.isArray(out[curKey])) out[curKey] = [];
      const v = scalar(item[1]);
      if (v !== null) out[curKey].push(v);
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].trim();
    const raw = kv[2].trim();
    curKey = key;
    if (raw === '') { out[key] = null; continue; }
    if (/^\[[^\]]*\]$/.test(raw)) {
      out[key] = raw.slice(1, -1).split(',').map((s) => scalar(s)).filter((s) => s !== null);
      continue;
    }
    out[key] = scalar(raw);
  }
  return out;
}

function parseFrontMatter(text) {
  const body0 = text.replace(/^\uFEFF/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(body0);
  if (!m) return { data: {}, body: body0 };
  return { data: parseSimpleYaml(m[1]), body: body0.slice(m[0].length) };
}

/* ------------------------------------------------------------ Markdown */

/* ===== Obsidian 语法兼容 =====
   很多人用 Obsidian 写。Obsidian 有几套自己的记法，marked 不认识，
   直接构建会漏出一堆 [[方括号]] 和 ==等号==。这里先翻译成标准 Markdown。
   两层保护：跳过围栏代码块内部，也跳过行内 `代码` —— 免得把示例改坏。 */
function eachLine(md, fn) {
  let inFence = false;
  const out = [];
  for (const line of String(md).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; out.push(line); continue; }
    out.push(inFence ? line : outsideInlineCode(line, fn));
  }
  return out.join('\n');
}

// 按 `code` / ``code`` 切分，奇数下标是代码段，原样保留
function outsideInlineCode(line, fn) {
  return line
    .split(/(``[^`]*``|`[^`\n]*`)/g)
    .map((seg, i) => (i % 2 === 1 ? seg : fn(seg)))
    .join('');
}

function normalizeObsidian(md) {
  return eachLine(stripObsidianComments(md || ''), (line) => {
    // %%只有自己能看到的注释%% —— 不发布
    line = line.replace(/%%[\s\S]*?%%/g, '');

    // > [!note] 标题   →   > **标题**     （Obsidian 的 callout）
    line = line.replace(/^(\s*>\s*)\[!\w+\][+-]?\s*(.*)$/,
      (_m, q, title) => q + (title.trim() ? `**${title.trim()}**` : ''));

    // ![[图片.png]] / ![[图片.png|说明]] / ![[图片.png|400]]  →  ![说明](/assets/图片.png)
    line = line.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, target, alt) => {
      const t = target.trim();
      const src = /^(https?:)?\/\//.test(t) || t.startsWith('/') || t.startsWith('data:')
        ? t
        : `/assets/${t.replace(/^\.?\//, '')}`;
      let a = String(alt || '').trim();
      if (/^\d+(x\d+)?$/.test(a)) a = '';          // |400 这种是尺寸，不是说明文字
      return `![${a || t}](${src})`;
    });

    // [[目标|显示]] / [[目标]]  →  纯文本。站内没有对应网址，留个死链更糟。
    line = line.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g,
      (_m, target, label) => String(label || target).trim());

    // ==高亮==  →  <mark>高亮</mark>
    line = line.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');

    return line;
  });
}

// %%…%% 注释可以跨行，所以得整篇扫一遍。围栏代码块、行内 `代码` 里的 %% 不算注释。
function stripObsidianComments(md) {
  const out = [];
  let inFence = false;
  let inComment = false;

  for (const line of String(md).split('\n')) {
    if (!inComment && /^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) { out.push(line); continue; }

    let res = '';
    let i = 0;
    while (i < line.length) {
      if (inComment) {
        const end = line.indexOf('%%', i);
        if (end === -1) { i = line.length; break; }   // 注释到行尾还没结束 → 下一行继续
        inComment = false;
        i = end + 2;
        continue;
      }
      if (line.startsWith('%%', i)) { inComment = true; i += 2; continue; }
      if (line[i] === '`') {
        // 一整段行内代码原样抄过去（可能是不成对的，照抄即可）
        let n = 0;
        while (line[i + n] === '`') n++;
        let j = i + n;
        let closed = false;
        while (j < line.length) {
          if (line[j] === '`') {
            let k = j;
            while (line[k] === '`') k++;
            if (k - j === n) { j = k; closed = true; break; }
            j = k;
          } else j++;
        }
        res += line.slice(i, closed ? j : i + n);
        i = closed ? j : i + n;
        continue;
      }
      res += line[i++];
    }
    out.push(res);
  }
  return out.join('\n');
}

function renderMarkdown(md) {
  let html = marked.parse(normalizeObsidian(md));
  const toc = [];
  const used = new Set();

  // 给 h2~h4 加 id + 锚点，同时收集目录
  html = html.replace(/<h([2-4])>([\s\S]*?)<\/h\1>/g, (_m, lvl, inner) => {
    const text = stripTags(inner);
    let id = slugify(text);
    const baseId = id;
    let n = 2;
    while (used.has(id)) id = `${baseId}-${n++}`;
    used.add(id);
    if (lvl === '2' || lvl === '3') toc.push({ lvl: Number(lvl), id, text });
    return `<h${lvl} id="${id}">${inner}<a class="anchor" href="#${id}" aria-hidden="true">#</a></h${lvl}>`;
  });

  // 外链新窗口打开
  html = html.replace(/<a href="(https?:\/\/[^"]+)"(?![^>]*\btarget=)/g, '<a href="$1" target="_blank" rel="noopener noreferrer"');
  // 图片懒加载
  html = html.replace(/<img (?![^>]*\bloading=)/g, '<img loading="lazy" decoding="async" ');

  // Markdown 里写的根相对路径（/assets/x.png、/archive/）要加上 baseUrl，
  // 否则部署到项目页 https://user.github.io/<repo>/ 时会全部 404。
  const PREFIX = u('/').replace(/\/$/, '');   // baseUrl="/" 时为空串，项目页时为 "/<repo>"
  if (PREFIX) {
    html = html.replace(
      /(\b(?:src|href|poster)=")(\/(?!\/)[^"]*")/g,
      (_m, head, val) => head + PREFIX + val,
    );
  }

  return { html, toc };
}

function makeExcerpt(md, len = 92) {
  let inFence = false;
  let buf = '';
  for (const line of String(md).split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const t = line.trim();
    if (!t) { if (buf) break; else continue; }
    if (/^(#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|\||!\[|(-{3,}|\*{3,}|_{3,})$)/.test(t)) {
      if (buf) break; else continue;
    }
    buf += (buf ? ' ' : '') + t;
    if (buf.length > 260) break;
  }
  let s = buf
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)([\s\S]*?)\1/g, '$2')
    .replace(/(\*|_)([\s\S]*?)\1/g, '$2')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/^#+\s*/, '')
    .trim();
  if (s.length > len) s = s.slice(0, len).replace(/\s+\S*$/, '') + '…';
  return s;
}

function readingTime(md) {
  const cjk = (String(md).match(/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g) || []).length;
  const latin = (String(md).replace(/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
  return Math.max(1, Math.round(cjk / 400 + latin / 190));
}

/* ================================================================ 读取文章 */
/* ---------------------------------------------------------------- 文章体检 */
// 构建时顺手检查每篇文章的常见坑，只提示、不阻断。
// 目的是让在 Obsidian 里随手建的笔记不会「悄悄地」带着问题发布出去。
const C = process.stdout.isTTY
  ? { y: '\x1b[33m', c: '\x1b[36m', d: '\x1b[2m', r: '\x1b[0m' }
  : { y: '', c: '', d: '', r: '' };
const LINT = [];

function lintFile({ file, slug, url, date, fm, hasFm, hasExcerpt, tags, words, draft }) {
  const notes = [];
  if (!fm) {
    notes.push(`文件名没有 ${C.y}YYYY-MM-DD-${C.r} 前缀 —— 日期只能按今天（${date}）算，以后改文件名网址就变了`);
  }
  if (!hasFm) {
    notes.push(`没有 front-matter —— ${draft ? '' : `没有 ${C.y}draft${C.r} 标记，这篇会被当成已发布文章直接推到线上；`}标题只能拿文件名顶上`);
  }
  if (/[^\x00-\x7f]/.test(slug)) {
    notes.push(`网址含中文，浏览器里会显示成 ${C.d}${encodeURI(url)}${C.r} —— 建议在 front-matter 加一行 ${C.y}slug: english-name${C.r}`);
  }
  if (!hasExcerpt) notes.push(`没写 ${C.y}excerpt${C.r} —— 首页卡片摘要是从正文前 92 个字截的`);
  if (!tags.length) notes.push(`没有 ${C.y}tags${C.r}`);
  if (words < 40) notes.push(`正文只有 ${words} 字 —— 还没写完就先加 ${C.y}draft: true${C.r} 藏起来`);
  if (notes.length) LINT.push({ file, url, draft, notes });
}

function printLint() {
  if (!LINT.length) return;
  console.log(`\n文章体检 · ${LINT.length} 个文件有提示`);
  for (const it of LINT) {
    const tag = it.draft ? `${C.d}[草稿]${C.r} ` : '';
    console.log(`  ${C.c}${it.file}${C.r} ${tag}→ ${it.url}`);
    for (const n of it.notes) console.log(`    ! ${n}`);
  }
  console.log('');
}

function loadPosts() {
  if (!existsSync(POSTS_DIR)) mkdirSync(POSTS_DIR, { recursive: true });
  const files = readdirSync(POSTS_DIR).filter((f) => /\.md$/i.test(f)).sort();
  const posts = [];

  for (const file of files) {
    const raw = readFileSync(join(POSTS_DIR, file), 'utf8');
    const { data, body } = parseFrontMatter(raw);
    const md = normalizeObsidian(body);   // 摘要/字数也按翻译后的正文算

    // 文件名 YYYY-MM-DD-slug.md 提供默认日期和 slug
    const base = file.replace(/\.md$/i, '');
    const fm = /^(\d{4}-\d{2}-\d{2})[-_](.+)$/.exec(base);
    const fileDate = fm ? fm[1] : null;
    const fileSlug = fm ? fm[2] : base;

    const date = String(data.date || fileDate || today()).slice(0, 10);
    const slug = slugify(String(data.slug || fileSlug));
    const title = String(data.title || slug);
    const draft = data.draft === true;
    if (draft && !INCLUDE_DRAFTS) continue;

    const { html, toc } = renderMarkdown(body);
    const url = `/posts/${slug}/`;
    const tags = Array.isArray(data.tags) ? data.tags.map(String) : (data.tags ? [String(data.tags)] : []);
    const excerpt = data.excerpt ? String(data.excerpt) : makeExcerpt(md);
    const words = String(md).replace(/\s/g, '').length;

    lintFile({
      file, slug, url, date, fm,
      hasFm: Object.keys(data).length > 0,
      hasExcerpt: !!data.excerpt,
      tags, words, draft,
    });

    posts.push({
      file,
      slug,
      title,
      date,
      updated: data.updated ? String(data.updated).slice(0, 10) : null,
      excerpt,
      tags,
      cover: data.cover ? String(data.cover) : null,
      draft,
      toc,
      html,
      url,
      minutes: readingTime(md),
      words,
    });
  }

  posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
  return posts;
}

/* ================================================================ 页面骨架 */
const SOUND_BTN = `<button class="sound" id="snd" title="开启声音" aria-label="开启声音">
  <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 1.2v2.1a8.9 8.9 0 0 1 0 17.4v2.1a11 11 0 0 0 0-21.6z"/></svg>
</button>`;

const PROGRESS_BAR = `<div class="progress" id="progress"></div>`;

const DEV_SNIPPET = IS_DEV
  ? `<script>
(function(){var v=null;setInterval(function(){fetch('${u('/__build')}',{cache:'no-store'}).then(function(r){return r.text();}).then(function(t){if(v===null){v=t;}else if(v!==t){location.reload();}}).catch(function(){});},900);})();
</script>`
  : '';

function renderBg(mode) {
  const bg = CFG.background || {};
  const poster = u(bg.poster || '/assets/poster.jpg');
  if (mode === 'still') {
    return `<div class="bg bg--read">
  <img class="bgimg" src="${poster}" alt="" />
</div>`;
  }
  const sources = (bg.sources || [])
    .map((s) => `    <source src="${u(s.src)}" type="${esc(s.type)}" />`)
    .join('\n');
  return `<div class="bg">
  <video id="bgv" autoplay muted loop playsinline preload="auto" poster="${poster}">
${sources}
  </video>
</div>`;
}

function isNavActive(navHref, pagePath) {
  if (navHref === '/') return pagePath === '/';
  const p = navHref.replace(/\/$/, '');
  return pagePath === p + '/' || pagePath.startsWith(p + '/') || (p === '/archive' && pagePath.startsWith('/posts/'));
}

function renderHeader(pagePath) {
  const parts = String(CFG.brand || CFG.title).split('·');
  const brand = parts.length === 2 ? `${esc(parts[0])}<span>·</span>${esc(parts[1])}` : esc(CFG.brand || CFG.title);
  const links = (CFG.nav || [])
    .map((n) => {
      const href = u(n.href);
      const cls = isNavActive(n.href, pagePath) ? ' class="active"' : '';
      return `    <a href="${href}"${cls}>${esc(n.text)}</a>`;
    })
    .join('\n');
  return `<header id="hdr">
  <a class="brand" href="${u('/')}">${brand}</a>
  <nav>
${links}
  </nav>
</header>`;
}

function renderFooter() {
  const year = new Date().getFullYear();
  const span = CFG.since && CFG.since !== year ? `${CFG.since}–${year}` : String(year);
  const links = [];
  links.push(`<a href="${u('/rss.xml')}">RSS</a>`);
  if (CFG.github) links.push(`<a href="${esc(CFG.github)}">GitHub</a>`);
  if (CFG.email) links.push(`<a href="mailto:${esc(CFG.email)}">Email</a>`);
  return `<footer id="contact">
  <div>© ${span} ${esc(CFG.title)} · ${esc(CFG.footerNote || '')}</div>
  <div>${links.join(' · ')}</div>
</footer>`;
}

function layout(o) {
  const bgMode = o.bgMode || (CFG.background && CFG.background.onArticlePages) || 'video';
  return `<!DOCTYPE html>
<html lang="${esc(CFG.lang || 'zh-CN')}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description || CFG.description)}" />
<meta name="author" content="${esc(CFG.author || '')}" />
<meta property="og:type" content="${o.ogType || 'website'}" />
<meta property="og:title" content="${esc(o.title)}" />
<meta property="og:description" content="${esc(o.description || CFG.description)}" />
<meta property="og:url" content="${esc(abs(o.path))}" />
<meta property="og:site_name" content="${esc(CFG.title)}" />
${o.cover ? `<meta property="og:image" content="${esc(abs(o.cover))}" />` : ''}
<link rel="alternate" type="application/rss+xml" title="${esc(CFG.title)}" href="${u('/rss.xml')}" />
<link rel="stylesheet" href="${u('/assets/style.css')}" />
${o.extraHead || ''}
</head>
<body>
${renderBg(o.pagePath === '/' ? 'video' : bgMode)}
${o.progress ? PROGRESS_BAR : ''}
${renderHeader(o.pagePath)}
${o.content}
${renderFooter()}
${SOUND_BTN}
<script src="${u('/assets/app.js')}" defer></script>
${DEV_SNIPPET}
</body>
</html>
`;
}

/* ================================================================ 各页面 */
function postCard(p) {
  const draft = p.draft ? '<i class="tag tag--draft">草稿</i>' : '';
  const tags = (p.tags.length || p.draft)
    ? `<span class="tags">${draft}${p.tags.slice(0, 3).map((t) => `<i class="tag">${esc(t)}</i>`).join('')}</span>`
    : '';
  return `      <a class="post" href="${u(p.url)}">
        <time>${fmtDots(p.date)}</time>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.excerpt)}</p>
        ${tags}
        <span class="arrow">→</span>
      </a>`;
}

function pageHome(posts) {
  const h = CFG.hero || {};
  const lines = (h.titleLines || [CFG.title]).join('<br />');
  const latest = posts.slice(0, Number(CFG.home?.latestCount ?? 3));
  const q = CFG.quote || {};

  const cards = latest.length
    ? latest.map(postCard).join('\n')
    : `      <p style="color:var(--ink-faint)">还没有文章。运行 <code>npm run new "我的第一篇文章"</code> 开始写。</p>`;

  const content = `
<section class="hero" id="top">
  <div class="hero-inner">
    <div class="kicker">${esc(h.kicker || '')}</div>
    <h1>${lines}</h1>
    <p>${esc(h.text || CFG.description)}</p>
    <div class="cta">
      ${h.primary ? `<a class="btn btn-solid" href="${u(h.primary.href)}">${esc(h.primary.text)}</a>` : ''}
      ${h.secondary ? `<a class="btn btn-ghost" href="${u(h.secondary.href)}">${esc(h.secondary.text)}</a>` : ''}
    </div>
  </div>
  <div class="scroll-hint"><span>Scroll</span><i></i></div>
</section>

<main>
  <section class="section" id="posts">
    <div class="section-head">
      <h2>${esc(CFG.home?.latestHeading || '最新文章')}</h2>
      <a class="more" href="${u('/archive/')}">全部 ${posts.length} 篇 →</a>
    </div>
    <div class="posts">
${cards}
    </div>
  </section>

  ${q.text ? `<section class="quote" id="about">
    <p>${q.text}</p>
    <span>${esc(q.cite || '')}</span>
  </section>` : ''}
</main>`;

  return layout({
    title: `${CFG.title} · ${CFG.subtitle || '我的博客'}`.replace(/ · $/, ''),
    description: CFG.description,
    path: '/',
    pagePath: '/',
    content,
  });
}

function pageArchive(posts) {
  const groups = new Map();
  for (const p of posts) {
    const y = p.date.slice(0, 4);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(p);
  }
  const blocks = [...groups.entries()]
    .map(([year, list]) => {
      const rows = list
        .map(
          (p) => `      <li>
        <a href="${u(p.url)}">
          <time>${fmtDots(p.date)}</time>
          <span>
            <span class="ttl">${esc(p.title)}</span>
            <span class="exc">${esc(p.excerpt)}</span>
          </span>
        </a>
      </li>`
        )
        .join('\n');
      return `    <h2 class="arch-year">${year}</h2>
    <ul class="arch-list">
${rows}
    </ul>`;
    })
    .join('\n');

  const content = `
<main>
  <section class="section">
    <div class="section-head">
      <h2>全部文章</h2>
      <a class="more" href="${u('/rss.xml')}">订阅 RSS →</a>
    </div>
    <div class="count-line">共 ${posts.length} 篇 · 约 ${posts.reduce((s, p) => s + p.minutes, 0)} 分钟读完</div>
${blocks || '    <p style="color:var(--ink-faint)">还没有文章。</p>'}
  </section>
</main>`;

  return layout({
    title: `全部文章 · ${CFG.title}`,
    description: `${CFG.title} 的全部文章归档`,
    path: '/archive/',
    pagePath: '/archive/',
    bgMode: 'still',
    content,
  });
}

function pagePost(p, posts) {
  const i = posts.indexOf(p);
  const newer = i > 0 ? posts[i - 1] : null;   // 数组按日期倒序
  const older = i < posts.length - 1 ? posts[i + 1] : null;

  const toc = p.toc.length >= 2
    ? `<nav class="toc">
  <b>本文目录</b>
  <ol>
${p.toc.map((t) => `    <li class="${t.lvl === 3 ? 'lv3' : 'lv2'}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join('\n')}
  </ol>
</nav>`
    : '';

  const tags = p.tags.length
    ? p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')
    : '';

  const cover = p.cover
    ? `<figure class="doc-cover"><img src="${u(p.cover)}" alt="${esc(p.title)}" /></figure>`
    : '';

  const pager = (newer || older)
    ? `<nav class="pager">
    ${newer ? `<a class="prev" href="${u(newer.url)}"><span class="dir">← 上一篇</span><span class="t">${esc(newer.title)}</span></a>` : '<span></span>'}
    ${older ? `<a class="next" href="${u(older.url)}"><span class="dir">下一篇 →</span><span class="t">${esc(older.title)}</span></a>` : '<span></span>'}
  </nav>`
    : '';

  const draftNote = p.draft
    ? `<div class="draft-note"><b>草稿</b> 只在本地预览可见，<code>npm run deploy</code> 不会发布它。写完后把 front-matter 里的 <code>draft: true</code> 改成 <code>false</code>（或删掉那一行）。</div>`
    : '';

  const content = `
<main>
  <article class="doc-wrap">
    <div class="doc-head">
      <div class="crumb"><a href="${u('/')}">首页</a> / <a href="${u('/archive/')}">文章</a></div>
      ${draftNote}
      <h1>${esc(p.title)}</h1>
      <div class="doc-meta">
        <time datetime="${p.date}">${fmtCn(p.date)}</time>
        <span>约 ${p.minutes} 分钟</span>
        <span>${p.words} 字</span>
        ${tags}
      </div>
    </div>
    ${cover}
    ${toc}
    <div class="prose">
${p.html}
    </div>
    ${pager}
  </article>
</main>`;

  return layout({
    title: `${p.title} · ${CFG.title}`,
    description: p.excerpt,
    path: p.url,
    pagePath: p.url,
    cover: p.cover,
    ogType: 'article',
    bgMode: (CFG.background && CFG.background.onArticlePages) || 'still',
    progress: true,
    extraHead: `<meta property="article:published_time" content="${p.date}" />`,
    content,
  });
}

function pageAbout() {
  const file = join(SRC, 'about.md');
  const raw = existsSync(file) ? readFileSync(file, 'utf8') : '# 关于\n\n还没有写关于页。编辑 `src/about.md`。';
  const { data, body } = parseFrontMatter(raw);
  const { html } = renderMarkdown(body);
  const q = CFG.quote || {};

  const content = `
<main>
  <article class="doc-wrap">
    <div class="doc-head">
      <div class="crumb"><a href="${u('/')}">首页</a> / 关于</div>
      <h1>${esc(data.title || '关于')}</h1>
    </div>
    <div class="prose">
${html}
    </div>
    ${q.text ? `<section class="quote" style="padding-left:0;padding-right:0;">
      <p>${q.text}</p>
      <span>${esc(q.cite || '')}</span>
    </section>` : ''}
  </article>
</main>`;

  return layout({
    title: `关于 · ${CFG.title}`,
    description: data.description || `关于 ${CFG.title}`,
    path: '/about/',
    pagePath: '/about/',
    bgMode: 'still',
    content,
  });
}

function page404() {
  const content = `
<div class="notfound">
  <div class="code">404</div>
  <h1>这个页面掉进黑洞了</h1>
  <p>链接可能写错了，或者这篇文章已经被删除。</p>
  <div class="cta" style="justify-content:center;opacity:1;">
    <a class="btn btn-solid" href="${u('/')}">回到首页</a>
    <a class="btn btn-ghost" href="${u('/archive/')}">全部文章</a>
  </div>
</div>`;
  return layout({
    title: `404 · ${CFG.title}`,
    description: '页面不存在',
    path: '/404.html',
    pagePath: '/404/',
    bgMode: 'still',
    content,
  });
}

function pageRss(posts) {
  // 订阅器里读到的是脱离站点的 HTML，所以：
  //   1) 去掉页面内目录和 #锚点（在阅读器里没有意义）
  //   2) 资源/链接换成绝对地址
  const cdata = (s) => `<![CDATA[${String(s).replace(/]]>/g, ']]&gt;')}]]>`;
  const toAbsolute = (h) => String(h)
    .replace(/<nav class="toc">[\s\S]*?<\/nav>/g, '')
    .replace(/<a class="anchor"[^>]*>#<\/a>/g, '')
    .replace(/((?:src|href|poster)=")\//g, `$1${SITE}/`);

  const items = posts.slice(0, 20).map((p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(abs(p.url))}</link>
      <guid isPermaLink="true">${esc(abs(p.url))}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${cdata(p.excerpt)}</description>
      <content:encoded>${cdata(toAbsolute(p.html))}</content:encoded>
${p.tags.map((t) => `      <category>${esc(t)}</category>`).join('\n')}
    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${esc(CFG.title)}</title>
    <link>${esc(abs('/'))}</link>
    <description>${esc(CFG.description)}</description>
    <language>${esc(CFG.lang || 'zh-CN')}</language>
    <atom:link href="${esc(abs('/rss.xml'))}" rel="self" type="application/rss+xml" />
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function pageSitemap(posts, extra) {
  const urls = ['/', '/archive/', '/about/', ...posts.map((p) => p.url), ...extra];
  const body = urls.map((p) => `  <url><loc>${esc(abs(p))}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

/* ================================================================ 写文件 */
const written = [];
function out(relPath, content) {
  const full = resolve(ROOT, relPath);
  // 安全网：绝不往工程目录之外写
  if (!full.startsWith(resolve(ROOT))) throw new Error(`拒绝写入越界路径: ${relPath}`);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
  written.push(relPath);
}

/** 清理上一次生成的目录（白名单 + 越界保护，assets/src 永不动） */
function cleanGenerated() {
  const guarded = [resolve(ROOT), resolve(ROOT, 'assets'), resolve(ROOT, 'src'), resolve(ROOT, 'node_modules')];
  for (const d of ['posts', 'archive', 'about', 'tags']) {
    const p = resolve(ROOT, d);
    if (guarded.includes(p)) continue;
    if (existsSync(p)) rmSync(p, { recursive: true, force: true });
  }
  for (const f of ['index.html', '404.html', 'rss.xml', 'sitemap.xml']) {
    const p = resolve(ROOT, f);
    if (guarded.includes(p)) continue;
    if (existsSync(p)) rmSync(p, { force: true });
  }
}

/* ================================================================ new 命令 */
function cmdNew() {
  const title = POSITIONAL[0];
  if (!title) {
    console.error('用法: npm run new -- "文章标题" [--slug my-slug] [--tags 前端,随笔] [--draft]');
    process.exit(1);
  }
  const date = today();
  const slug = slugify(flagValue('slug', title));
  const tagsRaw = flagValue('tags', '');
  const tags = tagsRaw ? tagsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const isDraft = FLAGS.has('--draft');

  let name = `${date}-${slug}.md`;
  let n = 2;
  while (existsSync(join(POSTS_DIR, name))) name = `${date}-${slug}-${n++}.md`;

  const fm = [
    '---',
    `title: ${title}`,
    `date: ${date}`,
    'excerpt: 一句话说明这篇在讲什么（会显示在首页卡片和归档列表上）。',
    tags.length ? `tags: [${tags.join(', ')}]` : 'tags: []',
    '# cover: /assets/p1.jpg',
    `draft: ${isDraft}`,
    '---',
    '',
    '## 第一个小标题',
    '',
    '在这里写正文。支持 **加粗**、*斜体*、`行内代码`、[链接](https://example.com)。',
    '',
    '```js',
    '// 代码块',
    'console.log("hello");',
    '```',
    '',
    '> 引用块长这样。',
    '',
    '- 列表项一',
    '- 列表项二',
    '',
    '| 表格 | 也 | 支持 |',
    '| --- | --- | --- |',
    '| a | b | c |',
    '',
  ].join('\n');

  mkdirSync(POSTS_DIR, { recursive: true });
  const full = join(POSTS_DIR, name);
  writeFileSync(full, fm, 'utf8');
  console.log(`已新建: src/posts/${name}`);
  console.log(`预览:   npm run dev  →  http://localhost:4321/posts/${encodeURI(slug)}/`);
}

/* ================================================================ 构建 */
function build() {
  const t0 = Date.now();
  cleanGenerated();

  const posts = loadPosts();

  out('index.html', pageHome(posts));
  out('archive/index.html', pageArchive(posts));
  out('about/index.html', pageAbout());
  out('404.html', page404());
  for (const p of posts) out(`posts/${p.slug}/index.html`, pagePost(p, posts));
  out('rss.xml', pageRss(posts));
  out('sitemap.xml', pageSitemap(posts, []));
  out('.nojekyll', '');   // 告诉 GitHub Pages 不要跑 Jekyll，直接托管静态文件

  // 复制样式与脚本
  mkdirSync(join(ROOT, 'assets'), { recursive: true });
  cpSync(join(SRC, 'style.css'), join(ROOT, 'assets', 'style.css'));
  cpSync(join(SRC, 'app.js'), join(ROOT, 'assets', 'app.js'));

  // 用 Obsidian 写的话，粘贴的图片会落进 vault 里的附件文件夹。
  // vault 开在 src/ 时就是 src/assets/ —— 一并合并进 assets/，网址仍然是 /assets/xxx。
  if (existsSync(join(SRC, 'assets'))) {
    cpSync(join(SRC, 'assets'), join(ROOT, 'assets'), { recursive: true });
  }

  const ms = Date.now() - t0;
  console.log(`构建完成 · ${posts.length} 篇文章 · ${written.length} 个文件 · ${ms}ms · baseUrl=${BASE}`);
  if (INCLUDE_DRAFTS) {
    const drafts = posts.filter((p) => p.draft);
    if (drafts.length) console.log(`（含 ${drafts.length} 篇草稿）`);
  }
  printLint();
  return posts;
}

/* ---------------------------------------------------------------- 入口 */
if (CMD === 'new') {
  cmdNew();
} else {
  build();
}
