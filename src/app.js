/* ==========================================================================
   黑洞手记 · 全站脚本
   由 build.mjs 复制到 assets/app.js，请勿直接改 assets 里的那份。
   ========================================================================== */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var video = document.getElementById('bgv');

  /* ---------- 背景视频 ---------- */
  if (video) {
    // 少数浏览器会拒绝自动播放：静音重试一次
    var p = video.play();
    if (p && p.catch) {
      p.catch(function () {
        video.muted = true;
        video.play().catch(function () {});
      });
    }

    // 手机 / 省流模式下不去下载整段视频
    if (window.matchMedia('(max-width: 640px)').matches && navigator.connection &&
        /2g|3g/.test(navigator.connection.effectiveType || '')) {
      video.removeAttribute('autoplay');
      video.pause();
    }

    // 极轻的鼠标视差，让背景"活"但不晃眼
    if (!reduceMotion) {
      var tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
      window.addEventListener('mousemove', function (e) {
        tx = (e.clientX / window.innerWidth - 0.5) * 14;
        ty = (e.clientY / window.innerHeight - 0.5) * 14;
        if (!raf) raf = requestAnimationFrame(tick);
      }, { passive: true });
      function tick() {
        cx += (tx - cx) * 0.06;
        cy += (ty - cy) * 0.06;
        video.style.transform = 'scale(1.06) translate3d(' + cx + 'px,' + cy + 'px,0)';
        raf = (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) ? requestAnimationFrame(tick) : null;
      }
    }
  } else {
    // 文章页用的是静态背景图，没有声音可开，把喇叭按钮藏掉
    document.body.classList.add('no-video');
  }

  /* ---------- 声音开关 ---------- */
  var btn = document.getElementById('snd');
  if (btn && video) {
    btn.addEventListener('click', function () {
      video.muted = !video.muted;
      if (!video.muted) { video.play().catch(function () {}); }
      btn.title = video.muted ? '开启声音' : '静音';
      btn.setAttribute('aria-label', btn.title);
      btn.style.color = video.muted ? '' : '#cf9a5c';
    });
  }

  /* ---------- 滚动时导航变色 ---------- */
  var hdr = document.getElementById('hdr');
  if (hdr) {
    var onScroll = function () {
      hdr.classList.toggle('scrolled', window.scrollY > 40);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- 卡片滚动入场 ---------- */
  var cards = document.querySelectorAll('.post');
  if (cards.length) {
    if ('IntersectionObserver' in window && !reduceMotion) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en, i) {
          if (en.isIntersecting) {
            setTimeout(function () { en.target.classList.add('in'); }, i * 90);
            io.unobserve(en.target);
          }
        });
      }, { threshold: 0.2 });
      cards.forEach(function (c) { io.observe(c); });
    } else {
      cards.forEach(function (c) { c.classList.add('in'); });
    }
  }

  /* ---------- 阅读进度条（文章页） ---------- */
  var bar = document.getElementById('progress');
  if (bar) {
    var onProg = function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
    };
    window.addEventListener('scroll', onProg, { passive: true });
    window.addEventListener('resize', onProg);
    onProg();
  }
})();
