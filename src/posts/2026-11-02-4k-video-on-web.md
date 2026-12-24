---
title: 把一段 4K 视频放进网页，我踩过的坑
date: 2026-11-02
excerpt: 体积、编解码、首帧、移动端流量——四件事决定了你的动态背景是加分还是灾难。
tags: [前端, 视频, 性能]
cover: /assets/p1.jpg
draft: false
---

想要一个会动的首页背景，听起来只是 `<video autoplay>` 一行的事。真做起来，我从一个 380MB 的 4K 原片，磨到了一个 9MB 的 webm。中间踩的坑，记一下。

## 第一件事：原片根本不能直接用

相机和剪辑软件导出的 4K，通常是 H.264 High Profile、码率 60–100 Mbps、还带一条没人要的音轨。30 秒就是 300MB 上下。

网页背景视频的目标完全不一样：**无声、循环、无字幕、可以压到很糊**。所以第一步永远是转码，而不是裁剪。

```bash
# 降到 1080p，去掉音轨，H.264 兼容性最好
ffmpeg -i raw.mp4 \
  -vf "scale=1920:-2" \
  -c:v libx264 -crf 26 -preset slow \
  -an -movflags +faststart \
  bg.mp4

# 同样内容再出一份 webm，体积通常能再小 40%
ffmpeg -i raw.mp4 \
  -vf "scale=1920:-2" \
  -c:v libvpx-vp9 -crf 34 -b:v 0 \
  -an \
  bg.webm
```

几个参数值得单独说：

- **`scale=1920:-2`**：`-2` 表示按比例算高度并保证是偶数。H.264 要求宽高为偶数，写 `-1` 有时会报错。
- **`-an`**：删掉音轨。背景视频静音播放，留着音轨只是白占体积。
- **`-movflags +faststart`**：把 moov atom 挪到文件头。没有这个，浏览器必须下载完整个文件才能开始播——这一条最容易被忽略，也最致命。
- **`-crf` 而不是 `-b:v`**：恒定质量比恒定码率更适合内容复杂度不均的素材。H.264 用 23–28，VP9 用 32–36。

> 如果背景只是氛围，`scale=1280:-2` 完全够用。反正上面盖着渐变遮罩，没人看得出 720p 和 4K 的区别。

## 第二件事：一份视频不够，要两份

Safari 对 VP9 的支持长期不完整，Chrome 又不喜欢体积大的 H.264。所以标准写法是两个 `<source>` 都放进去，让浏览器自己挑：

```html
<video id="bgv" autoplay muted loop playsinline preload="auto" poster="assets/poster.jpg">
  <source src="assets/bg.webm" type="video/webm" />
  <source src="assets/bg.mp4" type="video/mp4" />
</video>
```

顺序有讲究：**webm 放前面**。浏览器按顺序探测，支持就用小的那个，不支持自动回落。

三个属性一个都不能少：

| 属性 | 少了会怎样 |
| --- | --- |
| `muted` | 绝大多数浏览器直接拒绝自动播放 |
| `playsinline` | iOS Safari 会强制全屏播放，页面就废了 |
| `autoplay` | 不自动播，等于没放 |

即使这样，还是可能被拒。补一个静默重试：

```js
var p = video.play();
if (p && p.catch) {
  p.catch(function () {
    video.muted = true;
    video.play().catch(function () {});
  });
}
```

## 第三件事：首帧决定第一印象

视频还没下载完的时候，那块区域是黑的。`poster` 就是用来填这个空的：

```bash
ffmpeg -i bg.mp4 -vframes 1 -ss 00:00:01 -q:v 3 poster.jpg
```

`-ss 1` 是因为第 0 帧常常是转场残影。挑一帧画面最完整、主体最清楚的，压到 100–200KB。它同时也是 `<img>` 静态回退方案的素材——文章页我就只用了这张图，不加载视频。

## 第四件事：移动端不是小屏电脑

手机流量和电量都金贵。两层防护：

**一，用 CSS 直接不显示。** 配合媒体查询把 `video` 换成静态图，或者干脆纯色。

**二，尊重系统的"减少动态效果"。**

```css
@media (prefers-reduced-motion: reduce){
  .bg video{ display:none; }
  *{ animation:none !important; transition:none !important; }
}
```

这不是可选项。前庭功能障碍的用户看到大幅视差和循环视频会真的难受，而 WCAG 2.2.2 对自动播放媒体也有明确要求。

**三，网络差就别下载。** `navigator.connection` 不是全平台都有，但有的时候很好用：

```js
if (window.matchMedia('(max-width: 640px)').matches && navigator.connection &&
    /2g|3g/.test(navigator.connection.effectiveType || '')) {
  video.removeAttribute('autoplay');
  video.pause();
}
```

## 顺带：让背景"活"但不晃眼

纯循环视频容易显得死板。加一点鼠标视差，幅度控制在十几个像素以内，配合缓动，就会有一种呼吸感：

```js
var tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
window.addEventListener('mousemove', function (e) {
  tx = (e.clientX / window.innerWidth - 0.5) * 14;
  ty = (e.clientY / window.innerHeight - 0.5) * 14;
  if (!raf) raf = requestAnimationFrame(tick);
}, { passive: true });

function tick() {
  cx += (tx - cx) * 0.06;   // 0.06 这个系数就是"跟手但不晕"的关键
  cy += (ty - cy) * 0.06;
  video.style.transform = 'scale(1.06) translate3d(' + cx + 'px,' + cy + 'px,0)';
  raf = (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) ? requestAnimationFrame(tick) : null;
}
```

两个细节：

1. `scale(1.06)` 留出余量，否则平移会露出黑边。
2. 收敛到阈值以内就把 `raf` 置空，别一直空转吃 CPU。

## 最后的账

| 版本 | 体积 | 说明 |
| --- | --- | --- |
| 原片 4K | 380 MB | 不可能上线 |
| 1080p H.264 | 15 MB | 回落方案 |
| 1080p VP9 | 9 MB | 主力 |
| 1080p 首帧 JPG | 125 KB | poster + 文章页背景 |

首页加载 9MB 依然不算轻。如果内容更重要，把视频只留在首页、内页全部换成 poster 静图，是我目前觉得最划算的折中——这个站就是这么做的。

---

再往下就是 CDN 和按需加载的领域了。等哪天流量真的成为问题，再写第二篇。
