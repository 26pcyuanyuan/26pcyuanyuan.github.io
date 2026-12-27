---
title: 关于
description: 关于黑洞手记，以及写这个站的人。
---

这里是一个人的博客，写得慢，想得久。

## 为什么叫黑洞手记

黑洞的事件视界是一条单向的线：进去的信息出不来，但视界之外的人依然能从吸积盘的光里读出很多事。

写博客差不多也是这样。想清楚的东西落下来，写不出来的那部分，至少留下了痕迹。

## 这里写什么

- **踩过的坑**——尤其是那种"文档里没写、报错信息还骗人"的问题
- **工具链**——Windows 上的 C/C++、构建、驱动、硬件排查
- **前端与视觉**——怎么用最少的代码做出不廉价的效果

不写教程搬运，不写没亲手验证过的东西。每一篇都对应一次真实的折腾。

## 这个站是怎么做的

没有框架，没有数据库，没有构建工具链的堆叠。

```
src/posts/*.md   →  build.mjs (Node + marked)  →  静态 HTML
```

- 文章是纯 Markdown，带一小段 front-matter
- 一个 `build.mjs` 负责生成首页、归档页、文章页、RSS、sitemap
- 一个 `dev.mjs` 负责本地预览和自动重建
- 背景视频用 `<video>` + webm/mp4 双源回落，内页只加载静态 poster
- 部署就是把生成的 HTML 推到 GitHub Pages

整个生成器不到 700 行，依赖只有一个 `marked`。想改样式，改 `src/style.css`；想改站点信息，改 `site.config.json`。

## 联系

- GitHub：[@26pcyuanyuan](https://github.com/26pcyuanyuan)
- Email：<3510200463@qq.com>
- RSS：[/rss.xml](/rss.xml)

---

如果你从某篇文章里解决了问题，那就够了。
