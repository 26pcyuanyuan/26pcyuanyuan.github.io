# 黑洞手记 · blackhole-notes

一个**零框架**的 Markdown 静态博客生成器。没有 React、没有 Webpack、没有数据库 ——
一个不到 700 行的 Node 脚本，把 `src/posts/*.md` 变成一套能直接丢到 GitHub Pages 上的静态 HTML。

视觉沿用原来的「黑洞手记」单页：星空背景视频、鼠标视差、打字机标题、卡片入场动画。

---

## 三条命令就够了

```bash
npm install          # 装依赖（只有 marked 一个）
npm run dev          # 本地预览 http://localhost:4321/ ，存盘自动重建 + 自动刷新
npm run deploy       # 构建 + 提交 + 推送到 GitHub Pages
```

> 第一次 `npm run dev` 之前如果还没装依赖，先跑 `npm install`。
> 只想生成一次静态文件、不开服务器：`npm run build`。

---

## 目录结构

```
blog_site/
├─ src/                    ← 你只需要碰这里（也是 Obsidian 的 vault）
│  ├─ posts/               ← 文章，一篇一个 .md
│  │  ├─ 2026-11-02-4k-video-on-web.md
│  │  ├─ 2026-10-27-msvc-moved-to-d.md
│  │  └─ 2026-10-12-lights-ec-bios.md
│  ├─ assets/              ← Obsidian 粘贴的截图落在这里，构建时合并进 /assets
│  ├─ about.md             ← 「关于」页
│  ├─ style.css            ← 全站样式
│  ├─ app.js               ← 全站交互（星空视差、滚动进度、热刷新轮询…）
│  ├─ .obsidian/app.json   ← 预置好的 Obsidian 配置（附件夹、链接格式）
│  └─ _legacy-index.html.bak   ← 改造前那个手写单页的备份，留着对照
│
├─ assets/                 ← 图片、视频等静态资源（原样拷到产物里）
├─ site.config.json        ← 站点配置：标题、导航、首页文案、背景视频…
│
├─ build.mjs               ← 生成器（Markdown → HTML）
├─ dev.mjs                 ← 本地预览服务器 + 文件监听
├─ deploy.mjs              ← 发布脚本
│
└─ index.html              ↓
   archive/index.html      ↓
   about/index.html        ↓
   posts/*/index.html      ↓
   404.html                ↓
   rss.xml  sitemap.xml    │  ← 以上全部是 build.mjs 生成的产物，
   assets/style.css        │     不要手工改（改了也会被覆盖）
   assets/app.js           ↓
```

---

## 怎么写一篇文章

### 1. 新建

```bash
npm run new -- "我的第一篇文章"
```

会在 `src/posts/` 下生成 `2026-12-24-我的第一篇文章.md`，带好 front-matter 骨架和一份语法示例。

> `--` 是必须的，不然 npm 会把参数吃掉。

可选参数：

```bash
npm run new -- "我的第一篇文章" --slug hello-world --tags 前端,随笔 --draft
```

| 参数 | 作用 |
| --- | --- |
| `--slug` | 自定义网址路径。默认从标题生成 |
| `--tags` | 逗号分隔，显示在卡片和文章头 |
| `--draft` | 标记为草稿，`npm run build` 会跳过它 |

### 2. 文件顶部的 front-matter

```yaml
---
title: 把一段 4K 视频放进网页，我踩过的坑
date: 2026-11-02
excerpt: 一句话摘要，会显示在首页卡片和归档列表上。不写就从正文自动截。
tags: [前端, 视频, 性能]
cover: /assets/p1.jpg
draft: false
---
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 文章标题 |
| `date` | 否 | `YYYY-MM-DD`。不写就用**文件名里的日期**，再没有就用今天 |
| `excerpt` | 否 | 摘要。不写自动从正文前 92 字截取 |
| `tags` | 否 | 字符串数组，首页卡片最多显示 3 个 |
| `cover` | 否 | 配图路径，以 `/` 开头（相对站点根）。没有就用默认 poster |
| `draft` | 否 | `true` = 草稿，正式构建时跳过；`npm run build -- --drafts` 可以带上草稿 |
| `slug` | 否 | 覆盖网址路径，一般不用写 |
| `updated` | 否 | 修订日期，会显示在文章头部 |

**文件名格式**：`YYYY-MM-DD-slug.md`。日期和 slug 都从这里取，所以文件名规范就够了，front-matter 里可以不写 `date`。

### 3. 正文

标准 Markdown，marked 渲染。这些都能用：

````markdown
## 二级标题          → 自动进目录（TOC），自动加锚点
### 三级标题         → 也进目录，缩进一级

**加粗**  *斜体*  `行内代码`  [链接](https://example.com)

> 引用块

- 无序列表
1. 有序列表

| 表格 | 也 | 支持 |
| --- | --- | --- |
| a | b | c |

```js
// 带语言标注的代码块
console.log('hello');
```

![图片说明](/assets/p1.jpg)
````

**图片放哪？** 丢进 `assets/`，然后写 `![说明](/assets/xxx.jpg)`。路径一律以 `/` 开头。

**目录（TOC）** 是自动生成的：文章里有 ≥2 个 `##`/`###` 就会出现，不用手写。

### 4. 看效果

```bash
npm run dev
```

打开 http://localhost:4321/ 。改 `src/` 下任何文件、改 `site.config.json`，**存盘就自动重建并刷新页面**，不用手动 `npm run build`。

想换个端口：`npm run dev -- --port 8080`

### 5. 文章体检

每次 `npm run build` / `npm run dev` 最后，会顺手给每篇文章做个体检，把常见坑打在终端里（**只提示、不阻断构建**）：

- 文件名没有 `YYYY-MM-DD-` 前缀 —— 日期只能按今天算，以后改文件名网址就变了
- 没有 front-matter —— 没有 `draft` 标记会被当成已发布文章直接推上线，标题也只能拿文件名顶上
- 网址含中文 —— 建议 front-matter 加一行 `slug: english-name`
- 没写 `excerpt`、没写 `tags`
- 正文 < 40 字 —— 还没写完就先 `draft: true`

照着提示改就行，不用记规则。示例：

```
文章体检 · 1 个文件有提示
  又一次我又忘了.md → /posts/又一次我又忘了/
    ! 文件名没有 YYYY-MM-DD- 前缀 —— 日期只能按今天（2026-12-24）算，以后改文件名网址就变了
    ! 没有 front-matter —— 没有 draft 标记，这篇会被当成已发布文章直接推到线上；标题只能拿文件名顶上
    ! 网址含中文，浏览器里会显示成 /posts/%E5%8F%88.../ —— 建议在 front-matter 加一行 slug: english-name
    ! 没写 excerpt —— 首页卡片摘要是从正文前 92 个字截的
    ! 没有 tags
    ! 正文只有 9 字 —— 还没写完就先加 draft: true 藏起来
```

---

## 用 Obsidian 写（推荐）

这个博客**原生兼容 Obsidian**。不用装插件，不用导出，直接把 `src/` 当 vault 打开就能写。

### 打开

Obsidian → **Open folder as vault** → 选

```
C:\Users\jiang\Documents\deepseek-harness\default-workspace\blog_site\src
```

配置已经预置在 [`src/.obsidian/app.json`](src/.obsidian/app.json)，第一次打开就生效：

| 设置项 | 值 | 为什么 |
| --- | --- | --- |
| 附件默认位置 | `assets` 文件夹 | 粘贴的截图落在 `src/assets/`，构建时自动合并到网站的 `/assets/` |
| 新建链接格式 | 基于 vault 根目录的绝对路径 | 生成 `/assets/xxx.png`，正好是网站能认的路径 |
| 使用 Wiki 链接 | **关** | 生成标准 Markdown 链接 |
| 新建笔记位置 | `posts` 文件夹 | 新笔记直接落在文章目录 |

> 如果你的 Obsidian 已经打开过这个 vault 并覆盖了配置，手动确认这三项：
> **设置 → 文件与链接** → 「新建附件的默认位置」= 指定文件夹 `assets`；
> 「新建链接的格式」= 基于 vault 根目录的绝对路径；「使用 Wiki 链接」= 关。

### 写

在 `posts/` 里新建笔记，**文件名写成 `YYYY-MM-DD-随便什么.md`**（日期和网址都从这里取），
然后在最上面加 front-matter（Obsidian 会显示成「属性」面板，可以直接点着填）：

```yaml
---
title: 我的文章标题
date: 2026-12-24
excerpt: 首页卡片上显示的那句话
tags: [随笔]
draft: true
---
```

不想手打 front-matter 的话，在终端跑 `npm run new -- "标题" --draft`，再去 Obsidian 里打开生成的文件写正文。

### 边写边看

另开一个终端：

```bash
npm run dev
```

浏览器开 http://localhost:4321/ ，**在 Obsidian 里存盘，网页自动刷新**。

草稿（`draft: true`）在本地预览是**看得见**的，卡片上有虚线「草稿」标签、文章顶上有条提示；
但 `npm run deploy` 正式发布时会跳过它。写完改成 `draft: false` 再发布。

### Obsidian 特有记法的处理

Obsidian 有几套自己的写法，marked 不认识。构建时会自动翻译：

| 你写的 | 网页上变成 |
| --- | --- |
| `![[图片.png]]` / `![[图片.png\|说明]]` | `<img src="/assets/图片.png">` |
| `> [!note] 标题` / `> [!tip]` / `> [!warning]` | 引用块 + 粗体标题 |
| `==高亮==` | `<mark>高亮</mark>`（暗金色底） |
| `%%私有注释%%` | **整段删掉**，不发布 |
| `[[双向链接]]` / `[[目标\|显示]]` | 纯文本（站内没有对应网址，留死链更糟） |

**代码块和行内代码里的内容一律不动** —— 所以你想在文章里*展示*这些记法本身，
用 `` `[[这样]]` `` 或围栏代码块包起来就行。

想链到站内其他页面，写标准 Markdown 链接：`[归档](/archive/)`、`[某篇文章](/posts/slug/)`。

### 图片

直接往笔记里**粘贴截图**（Ctrl+V）或拖文件进去，Obsidian 会存到 `src/assets/` 并插入引用。
构建时 `src/assets/` 会合并进网站的 `assets/`，网址是 `/assets/<文件名>`。

手写的话就写 `![说明](/assets/xxx.jpg)`，路径以 `/` 开头。

> 图片文件名建议用英文/数字，中文名也能用（会自动 URL 编码），但换机器同步时容易出乱子。

### 哪些东西别在 Obsidian 里改

`src/style.css` 和 `src/app.js` 会在 Obsidian 文件列表里出现（因为 vault 就是 `src/`），
它们是全站样式和交互脚本，用别的编辑器改更合适。生成的 HTML 在 vault 外面，看不到，也就误改不了。

---

## 改站点设置

全在 `site.config.json`：

| 字段 | 改什么 |
| --- | --- |
| `title` / `brand` | 浏览器标题、左上角站名 |
| `description` | SEO 描述、RSS 副标题 |
| `author` / `email` / `github` | 页脚联系方式、RSS 作者 |
| `nav` | 顶部导航项（`text` + `href`） |
| `hero.titleLines` | 首页大标题，一行一项，可以内嵌 `<em>` 做强调色 |
| `hero.text` | 大标题下面那段话 |
| `hero.primary` / `secondary` | 两个按钮的文字和链接 |
| `home.latestCount` | 首页显示几篇最新文章（默认 3） |
| `quote` | 首页底部那句话 + 署名 |
| `footerNote` | 页脚小字 |
| `background.sources` | 背景视频，webm 在前 mp4 兜底 |
| `background.poster` | 视频加载前的静帧 |
| `background.onArticlePages` | `still` = 文章页用静帧（省流量）；改成 `video` 则文章页也放视频 |
| `baseUrl` / `siteUrl` | **一般不用手改**，`npm run deploy` 会自动算好写回来 |

改样式就编辑 `src/style.css`，改交互就编辑 `src/app.js` —— 构建时会原样拷到 `assets/`。

---

## 发布到 GitHub Pages

### 第一次（三步）

**第 1 步：在 GitHub 上建一个空仓库**

打开 https://github.com/new ，Repository name 随便填（比如 `blackhole-notes`），
选 **Public**，**不要**勾 README / .gitignore / license，点 Create repository。

**第 2 步：推送**

> 推送前先把正在跑的 `npm run dev` 停掉（在它的终端按 `Ctrl+C`）。预览会带上草稿、发布不带草稿，
> 两个进程写的是同一个输出目录，同时跑会把草稿页带进上线版本。`npm run deploy` 发现预览还开着会直接拦下来提醒你。

```bash
npm run deploy -- --repo https://github.com/<你的用户名>/blackhole-notes.git
```

`deploy.mjs` 会自动做这些事：

1. 检查 git 身份（`user.name` / `user.email`），没配会告诉你怎么配
2. 还不是 git 仓库就 `git init -b main`
3. **判断你的 Pages 网址类型**，并把 `baseUrl` 写回 `site.config.json`：

   | 仓库名 | 类型 | 网址 | baseUrl |
   | --- | --- | --- | --- |
   | `<用户名>.github.io` | 用户名页 | `https://<用户名>.github.io/` | `/` |
   | 其他任何名字 | 项目页 | `https://<用户名>.github.io/<仓库名>/` | `/<仓库名>/` |

4. 用正确的 `baseUrl` 重新构建（链接、图片、视频路径全部自动带上子路径前缀）
5. `git add -A` → `commit` → `push -u origin main`

> 第一次 push 时 Windows 会弹浏览器让你登录 GitHub 授权，**别把窗口关掉**。

**第 3 步：开启 Pages（只做一次）**

1. 打开 `https://github.com/<用户名>/<仓库>/settings/pages`
2. **Build and deployment** → Source 选 **Deploy from a branch**
3. Branch 选 `main`，目录选 `/ (root)`，点 **Save**
4. 等 1–2 分钟，访问脚本最后打印出来的网址

### 以后

写完文章，存盘，然后：

```bash
npm run deploy
```

就更新了。构建、提交、推送全自动，Pages 那边 1–2 分钟后生效。
发布前先停掉 `npm run dev`（Ctrl+C）——预览和发布写同一个目录，同时跑会互相覆盖。

### deploy 的其他用法

```bash
npm run deploy -- --dry              # 只看会做什么（体积、baseUrl、要提交的文件），不推送
npm run deploy -- --msg "修个错别字"   # 自定义提交说明（默认是 "blog: 更新 2026-12-24"）
npm run deploy -- --create           # 装了 GitHub CLI 时：自动建仓 + 自动开启 Pages
```

想用 `--create` 全自动，先装 GitHub CLI：

```bash
winget install --id GitHub.cli
gh auth login
npm run deploy -- --create
```

### 仓库太大怎么办

`assets/` 里的视频加起来约 49 MB（`bg.mp4` 14 MB、`bg.webm` 8.6 MB、`p1.webm` 7.6 MB…）。
GitHub 单文件上限 100 MB、仓库建议 1 GB 以内，所以**能推上去**，只是首次 push 会慢一点，
访客加载也会慢一点。`npm run deploy` 会在推送前统计体积并在超过 40 MB 时提醒。

想瘦身，把 `site.config.json` 的 `background.sources` 换成小体积版本：

```json
"sources": [
  { "src": "/assets/bg-m.mp4", "type": "video/mp4" }
]
```

然后把大文件从版本控制里摘掉：

```bash
git rm --cached assets/bg.mp4 assets/bg.webm
npm run deploy
```

---

## 生成器都产出了什么

| 产物 | 说明 |
| --- | --- |
| `index.html` | 首页：hero + 最新文章卡片 + 引言 + 页脚 |
| `posts/<slug>/index.html` | 文章页：面包屑、阅读时长/字数、TOC、上一篇/下一篇 |
| `archive/index.html` | 归档：按年份分组的全部文章 |
| `about/index.html` | 关于页，内容来自 `src/about.md` |
| `404.html` | 自定义 404（GitHub Pages 会自动用它） |
| `rss.xml` | RSS 订阅源，最近 20 篇全文 |
| `sitemap.xml` | 站点地图 |
| `assets/style.css`、`assets/app.js` | 从 `src/` 原样拷来 |
| `.nojekyll` | 告诉 GitHub Pages 别跑 Jekyll，直接托管静态文件 |

其他自动做的事：

- **URL 前缀**：所有内部链接、图片、视频路径都会自动加上 `baseUrl`，项目页子路径下不会 404
- **阅读时长/字数**：按中文 400 字/分钟、英文 190 词/分钟估算
- **锚点与 TOC**：`##`/`###` 自动生成 `id`（重复会加 `-2`、`-3`）并收进目录
- **SEO**：每页独立 `<title>` / `description` / Open Graph / canonical
- **RSS 全文**：订阅器里能直接读完整文章，不是只有摘要

---

## 常见问题

**`npm run dev` 打不开 / 端口被占**
换个端口：`npm run dev -- --port 8080`。

**页面样式没变**
浏览器硬刷新 `Ctrl + F5`。`assets/style.css` 是拷过去的，改了 `src/style.css` 存盘后 dev 服务器会自动重建。

**文章没出现在首页**
检查 front-matter 里是不是 `draft: true`。草稿在 `npm run dev` 里看得见（带「草稿」标签），
但 `npm run deploy` 会跳过。想临时把草稿也构建出来：`npm run build -- --drafts`。

**Obsidian 里粘贴的图片在网页上不显示**
图片应该在 `src/assets/` 里，网页上的地址是 `/assets/<文件名>`。如果 Obsidian 把它存到了
别的地方（比如 vault 根目录或 `posts/` 旁边），去 **设置 → 文件与链接 → 新建附件的默认位置**
改成「指定文件夹」`assets`，然后把已经存错的图片挪过去。

**Obsidian 把 `[[链接]]` 或 `==高亮==` 原样显示在网页上了**
说明它出现在代码块或行内代码里 —— 那是故意的，代码内容一律不翻译。想让它生效就把它移出代码块。

**部署上去图片/样式全 404**
`baseUrl` 不对。项目页必须是 `/<仓库名>/`。直接跑一次 `npm run deploy`，它会自己算好写回配置。

**push 失败**
按 `deploy.mjs` 打印的三条排查：① GitHub 授权窗口被关了；② 仓库还不存在；③ 需要代理
（`git config --global http.proxy http://127.0.0.1:7890`）。

**生成的 HTML 为什么也要提交？**
因为用的是 **Deploy from a branch**，GitHub Pages 直接托管仓库里的静态文件，不做构建。
这样最快也最省事。以后想换成 Actions 构建，把生成的 HTML 加进 `.gitignore` 就行。

---

## 依赖

只有一个运行时依赖：[`marked`](https://github.com/markedjs/marked)（Markdown → HTML）。
Node ≥ 18（用到 `node:fs` 的 recursive watch）。没有构建工具链，没有框架，没有锁死的版本地狱。
