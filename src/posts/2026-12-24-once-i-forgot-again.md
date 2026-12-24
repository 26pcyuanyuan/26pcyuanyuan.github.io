---
title: 又一次，我又忘了
date: 2026-12-24
excerpt: 下次再忘了怎么写博客，直接翻这一篇。
tags: [随笔]
draft: true
---

我又忘了咋写博客了。

所以这篇就用来记步骤，下次忘了打开它照着做。

## 从零到发布，四步

1. Obsidian 打开 vault：`blog_site/src`
2. 在 `posts/` 里新建笔记，文件名 `YYYY-MM-DD-english-slug.md`
3. 最上面写 front-matter（`title` / `date` / `excerpt` / `tags`，没写完就 `draft: true`）
4. 终端跑 `npm run dev`，浏览器开 http://localhost:4321/ ，存盘即刷新

写完了：把 `draft: true` 改成 `false`，然后 `npm run deploy`。

## 备注

> [!tip] 构建时会自动体检
> 每次 `npm run build` / `npm run dev` 结束都会打印「文章体检」，
> 文件名没日期、网址是中文、忘了写 excerpt、正文太短、草稿忘了关……都会被点出来。
> 跟着提示改就行，不用记规则。

%%
这一段是 Obsidian 私有注释，只在 Obsidian 里看得见，
构建时会被整段删掉，不会发布到网站上。
想写点不想给人看的备忘就放这儿。
%%
