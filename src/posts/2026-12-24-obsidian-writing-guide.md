---
title: 用 Obsidian 写这个博客
date: 2026-12-24
excerpt: 把 src/ 当成 Obsidian 的 vault 打开就能直接写。这篇本身就是一个例子 —— 里面用的全是 Obsidian 的记法，构建时会自动翻译成网页认得的标准 Markdown。
tags: [Obsidian, 工具, 随笔]
draft: true
---

%%这一行是 Obsidian 的私有注释，只有你在编辑器里看得见，构建时会被整行删掉，不会出现在网页上。%%

## 三步开始写

1. 打开 Obsidian → **Open folder as vault** → 选 `blog_site/src`
2. 在 `posts/` 里新建笔记，文件名写成 `2026-12-24-我的标题.md`
3. 另开一个终端跑 `npm run dev`，浏览器开 http://localhost:4321/ —— **存盘就自动刷新**

> [!tip] 配置文件已经放好了
> `src/.obsidian/app.json` 里已经把附件文件夹设成 `assets`、链接格式设成绝对路径、并且关掉了 `[[wikilink]]`。第一次打开 vault 时 Obsidian 会直接读它，不用再点设置。

## 这篇里用到的 Obsidian 记法

下面每一种都是 Obsidian 里顺手就会打出来的写法，构建时会被翻译掉：

==这是高亮==，Obsidian 里打两个等号包起来。

![[obsidian-test.svg]]

上面那张图是用 `![[obsidian-test.svg]]` 插进来的 —— 在 Obsidian 里直接粘贴截图也会生成这种写法。文件放在 `src/assets/`，构建时自动合并到网站的 `/assets/`，网址就是 `/assets/obsidian-test.svg`。

> [!note] 提示块
> Obsidian 的 callout（`> [!note]`、`> [!tip]`、`> [!warning]`）会被转成普通引用块加粗标题。样式上不做花哨的彩色框，跟整站的暗金色调保持一致。

`[[双向链接]]` 会被去掉方括号只留文字 —— 因为网站上没有对应的笔记网址，留个死链比留段文字更糟。如果你确实想链到站内某篇文章，写标准链接：[归档页](/archive/)。

## 想在文章里*展示*这些记法本身

用行内代码或者代码块包起来就不会被翻译 —— 比如 `[[这样]]`、`==这样==`、`![[这样.png]]`、`> [!note]`，它们在网页上会原样显示成代码。写技术文章的时候这点很重要，不然示例会被吃掉。

```
[[代码块里的也不会被动]]
==包括这些等号==
```

## 文章开头那段配置

每个 `.md` 文件最上面用 `---` 包起来的部分叫 front-matter，Obsidian 会把它显示成「属性」面板，可以直接点开填：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 文章标题 |
| `date` | 否 | `YYYY-MM-DD`，不写就用文件名里的日期 |
| `excerpt` | 否 | 首页卡片和归档列表上那句话，不写自动从正文截 |
| `tags` | 否 | 标签，Obsidian 里可以直接加 |
| `cover` | 否 | 配图，写 `/assets/xxx.jpg` |
| `draft` | 否 | `true` 就是草稿 |

## 草稿是什么意思

这篇文章现在 `draft: true`，所以：

- `npm run dev` 本地预览 **看得见**，标题旁边有个虚线的「草稿」标签，正文顶上还有一条提示
- `npm run deploy` 正式发布 **不会带上它**，构建时直接跳过

写完了就把 `draft` 改成 `false`（或者把那一行删掉），再 `npm run deploy`。

## 剩下的就是写

正文支持标准 Markdown：`##` 小标题（会自动进目录）、**加粗**、*斜体*、`行内代码`、代码块、引用、列表、表格、图片、链接。

```bash
npm run dev              # 边写边看
npm run new -- "标题"     # 想让脚本帮你生成 front-matter 骨架
npm run deploy           # 写完发布
```

写得慢一点，没关系。
