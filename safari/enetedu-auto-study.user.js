// ==UserScript==
// @name         全国高校教师网络培训中心 · 自动刷课助手
// @namespace    https://github.com/yibai99927/enetedu-auto-study-userscript
// @version      1.3.3
// @description  【网培刷课】全国高校教师网络培训中心自动刷课脚本。16倍速、静音续播、卡顿恢复、自动下一节。支持Chrome/Edge/Firefox/Safari，兼容Tampermonkey/Violentmonkey/Greasy Fork。仅供学习研究。
// @author       auto-study
// @match        https://www.enetedu.com/edu/*/personalCenter/MyCourse/*
// @match        https://www.enetedu.com/edu/*
// @match        https://onlinenew.enetedu.com/*
// @match        *://*.enetedu.com/edu/*
// @grant        none
// @run-at       document-idle
// @homepageURL  https://github.com/yibai99927/enetedu-auto-study-userscript
// @supportURL   https://github.com/yibai99927/enetedu-auto-study-userscript/issues
// @updateURL    https://raw.githubusercontent.com/yibai99927/enetedu-auto-study-userscript/master/safari/enetedu-auto-study.user.js
// @downloadURL  https://raw.githubusercontent.com/yibai99927/enetedu-auto-study-userscript/master/safari/enetedu-auto-study.user.js
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const STORAGE_KEY = 'enetedu-auto-config-v3';
  const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];

  const DEFAULT_CONFIG = {
    playbackRate: 16,
    muted: true,
    autoNext: true,
    autoRecover: true,
    checkIntervalMs: 1000,
    nearEndThreshold: 5,
    stuckThresholdSec: 12,
    maxRecoverAttempts: 3,
    reloadCooldownSec: 90,
    logPrefix: '[EneteduAuto]',
  };

  let CONFIG = loadConfig();
  const state = {
    lastTime: -1,
    lastMoveAt: Date.now(),
    recoverAttempts: 0,
    lastReloadAt: 0,
    lastNextClickAt: 0,
    enabled: true,
  };

  function loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return { ...DEFAULT_CONFIG, ...saved };
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        playbackRate: CONFIG.playbackRate,
        muted: CONFIG.muted,
        autoNext: CONFIG.autoNext,
        autoRecover: CONFIG.autoRecover,
      })
    );
  }

  const log = (...args) => console.log(CONFIG.logPrefix, ...args);

  function findVideos() {
    return Array.from(document.querySelectorAll('video')).filter(
      (v) => v.offsetParent !== null || v.clientWidth > 0 || v.readyState > 0
    );
  }

  function getMainVideo(videos) {
    if (!videos.length) return null;
    return videos.reduce((a, b) => ((a.duration || 0) > (b.duration || 0) ? a : b));
  }

  function bindRateGuard(video) {
    if (!video || video.dataset.autoStudyRateGuard) return;
    video.dataset.autoStudyRateGuard = '1';
    video.addEventListener('ratechange', () => {
      if (!state.enabled) return;
      if (video.playbackRate !== CONFIG.playbackRate) {
        video.playbackRate = CONFIG.playbackRate;
      }
    });
    video.addEventListener('ended', () => {
      if (!state.enabled || !CONFIG.autoNext) return;
      log('视频播放结束，尝试点击「下一部」');
      state.lastNextClickAt = 0;
      clickNextLesson(true);
    });
  }

  function applyVideoSettings(video, force = false) {
    if (!video) return;
    bindRateGuard(video);
    const sig = `${CONFIG.playbackRate}|${CONFIG.muted}`;
    if (!force && video.dataset.autoStudySig === sig) return;
    video.dataset.autoStudySig = sig;
    video.muted = CONFIG.muted;
    video.defaultMuted = CONFIG.muted;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.playbackRate = CONFIG.playbackRate;
    if (video.paused && !video.ended) video.play().catch(() => {});
  }

  function tryResume(video) {
    if (!video || video.ended) return false;
    if (video.paused) {
      applyVideoSettings(video, true);
      video.play().catch(() => {});
      log('检测到暂停，已尝试续播');
      return true;
    }
    return false;
  }

  function isVideoFinished(video) {
    if (!video || !video.duration || Number.isNaN(video.duration)) return false;
    return video.ended || video.currentTime >= video.duration - CONFIG.nearEndThreshold;
  }

  function normalizeText(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function clickByText(texts) {
    const candidates = document.querySelectorAll(
      'button, a, span, div[role="button"], .el-button, .btn, li, .el-tree-node__content'
    );
    for (const el of candidates) {
      const text = normalizeText(el.innerText || el.textContent);
      if (!text) continue;
      if (texts.some((t) => text.includes(t))) {
        if (el.offsetParent === null && el.clientHeight === 0) continue;
        el.click();
        log('已点击:', text);
        return true;
      }
    }
    return false;
  }

  /** 仅精确匹配「下一部 / 下一步」按钮，避免误点其它控件 */
  function clickExactButtonsInDoc(doc, texts) {
    if (!doc) return false;
    const candidates = doc.querySelectorAll(
      'button, a, [role="button"], .el-button, .btn'
    );
    const view = doc.defaultView || window;
    for (const el of candidates) {
      const text = normalizeText(el.innerText || el.textContent);
      if (!texts.includes(text)) continue;
      try {
        const style = view.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          continue;
        }
      } catch {
        continue;
      }
      if (el.offsetParent === null && el.clientHeight === 0) continue;
      el.click();
      log('已点击:', text);
      return true;
    }
    return false;
  }

  function clickNextPartButton() {
    const texts = ['下一部', '下一步'];
    if (clickExactButtonsInDoc(document, texts)) return true;

    // 仅查找「下一部」按钮时才进入 iframe，不做其它乱点
    const iframes = document.querySelectorAll('iframe');
    for (const iframe of iframes) {
      try {
        const doc = iframe.contentDocument;
        if (doc && clickExactButtonsInDoc(doc, texts)) return true;
      } catch {
        /* 跨域 iframe 跳过 */
      }
    }
    return false;
  }

  function isCompletedText(text) {
    return /100%|已完成|已学完|学习完成/.test(text || '');
  }

  function clickNextLesson(force = false) {
    if (!CONFIG.autoNext) return false;
    const now = Date.now();

    // 结束页「下一部」优先；force 时跳过冷却以便尽快点到
    if (force || now - state.lastNextClickAt >= 4000) {
      if (clickNextPartButton()) {
        state.lastNextClickAt = now;
        resetStuckState();
        return true;
      }
    }

    if (now - state.lastNextClickAt < 4000) return false;

    const nextTexts = [
      '下一节', '下一集', '下一讲', '下一个', '继续学习', '下一课时', '下一章', '下一条',
    ];
    if (clickByText(nextTexts)) {
      state.lastNextClickAt = now;
      resetStuckState();
      return true;
    }

    const treeNodes = Array.from(document.querySelectorAll('.el-tree-node, li, .chapter-item, .lesson-item'));
    const current = document.querySelector(
      '.el-tree-node.is-current, .active, .is-active, .current, .playing'
    );

    if (current) {
      const idx = treeNodes.indexOf(current.closest('.el-tree-node, li, .chapter-item, .lesson-item') || current);
      for (let i = idx + 1; i < treeNodes.length; i += 1) {
        const node = treeNodes[i];
        const text = node.innerText || '';
        if (!text || isCompletedText(text)) continue;
        const clickable = node.querySelector('.el-tree-node__content, a, span') || node;
        clickable.click();
        log('已切换到下一章节:', text.slice(0, 24));
        state.lastNextClickAt = now;
        resetStuckState();
        return true;
      }
    }

    const unfinished = treeNodes.find((el) => {
      const text = el.innerText || '';
      return text && !isCompletedText(text);
    });
    if (unfinished) {
      (unfinished.querySelector('.el-tree-node__content, a, span') || unfinished).click();
      log('已切换到未完成章节');
      state.lastNextClickAt = now;
      resetStuckState();
      return true;
    }

    return false;
  }

  function closePopups() {
    // 不用模糊匹配「关闭/确定」，也不点泛用 class `.close`，避免误点导致白屏
    clickByText(['知道了', '我知道了', '继续播放', '继续学习', '跳过']);
    document.querySelectorAll('.el-dialog__close, .modal-close, .layui-layer-btn0').forEach((el) => {
      if (el.offsetParent !== null) el.click();
    });
  }

  function resetStuckState() {
    state.lastTime = -1;
    state.lastMoveAt = Date.now();
    state.recoverAttempts = 0;
  }

  function recoverStuckVideo(video) {
    if (!CONFIG.autoRecover || !video) return false;

    const now = Date.now();
    const current = video.currentTime || 0;
    const moved = Math.abs(current - state.lastTime) > 0.3;

    if (moved || video.paused || video.ended || video.readyState < 2) {
      state.lastTime = current;
      state.lastMoveAt = now;
      if (moved) state.recoverAttempts = 0;
      return false;
    }

    const stuckSec = (now - state.lastMoveAt) / 1000;
    if (stuckSec < CONFIG.stuckThresholdSec) return false;

    state.recoverAttempts += 1;
    log(`检测到卡顿 ${Math.floor(stuckSec)}s，尝试恢复 (${state.recoverAttempts}/${CONFIG.maxRecoverAttempts})`);

    applyVideoSettings(video, true);
    video.play().catch(() => {});

    if (state.recoverAttempts === 1) {
      video.currentTime = Math.min(current + 0.5, (video.duration || current) - 1);
    } else if (state.recoverAttempts === 2) {
      video.load();
      setTimeout(() => {
        applyVideoSettings(video, true);
        video.currentTime = current;
        video.play().catch(() => {});
      }, 800);
    } else if (state.recoverAttempts >= CONFIG.maxRecoverAttempts) {
      const reloadGap = (now - state.lastReloadAt) / 1000;
      if (reloadGap >= CONFIG.reloadCooldownSec) {
        log('多次恢复失败，刷新页面');
        state.lastReloadAt = now;
        state.recoverAttempts = 0;
        location.reload();
        return true;
      }
      log('刷新冷却中，继续尝试续播');
    }

    state.lastMoveAt = now;
    return true;
  }

  function tick() {
    if (!state.enabled) return;

    closePopups();

    const videos = findVideos();
    if (videos.length === 0) {
      clickNextLesson();
      updateStatus();
      return;
    }

    videos.forEach((v) => applyVideoSettings(v));

    const mainVideo = getMainVideo(videos);
    if (!mainVideo) return;

    if (isVideoFinished(mainVideo)) {
      log('当前视频已结束，尝试点击「下一部」');
      clickNextLesson(true);
      updateStatus(mainVideo);
      return;
    }

    tryResume(mainVideo);
    recoverStuckVideo(mainVideo);

    if (mainVideo.playbackRate !== CONFIG.playbackRate) {
      mainVideo.playbackRate = CONFIG.playbackRate;
      log('平台重置了倍速，已改回', CONFIG.playbackRate + 'x');
    }

    updateStatus(mainVideo);
  }

  function createPanel() {
    if (document.getElementById('enetedu-auto-panel')) return;
    if (!document.body) return;

    const panel = document.createElement('div');
    panel.id = 'enetedu-auto-panel';
    panel.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:16px', 'z-index:999999',
      'background:#1f2937', 'color:#fff', 'padding:12px 14px', 'border-radius:10px',
      'font:12px/1.5 -apple-system,BlinkMacSystemFont,sans-serif',
      'box-shadow:0 6px 18px rgba(0,0,0,.28)', 'min-width:220px',
    ].join(';');

    const speedOptions = SPEED_OPTIONS.map(
      (s) => `<option value="${s}" ${s === CONFIG.playbackRate ? 'selected' : ''}>${s}x</option>`
    ).join('');

    panel.innerHTML = `
      <div style="font-weight:600;margin-bottom:8px;">网培自动刷课 v1.3.3</div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
        <label style="flex:1;">倍速
          <select id="enetedu-speed" style="width:100%;margin-top:4px;padding:4px;border-radius:6px;border:none;">
            ${speedOptions}
          </select>
        </label>
        <label style="display:flex;align-items:center;gap:4px;white-space:nowrap;">
          <input id="enetedu-muted" type="checkbox" ${CONFIG.muted ? 'checked' : ''}/> 静音
        </label>
      </div>
      <div style="display:flex;gap:10px;margin-bottom:6px;font-size:11px;">
        <label><input id="enetedu-auto-next" type="checkbox" ${CONFIG.autoNext ? 'checked' : ''}/> 自动下一节</label>
        <label><input id="enetedu-auto-recover" type="checkbox" ${CONFIG.autoRecover ? 'checked' : ''}/> 卡顿恢复</label>
      </div>
      <div id="enetedu-auto-status" style="opacity:.9;margin-bottom:6px;">初始化中...</div>
      <div style="display:flex;gap:6px;">
        <button id="enetedu-toggle" style="flex:1;padding:5px 0;border:none;border-radius:6px;cursor:pointer;">暂停脚本</button>
        <button id="enetedu-next-now" style="flex:1;padding:5px 0;border:none;border-radius:6px;cursor:pointer;">立即下一节</button>
      </div>
      <div style="margin-top:6px;font-size:10px;opacity:.65;">默认 16 倍速，最高可选 32 倍（受平台/浏览器限制）</div>
    `;
    document.body.appendChild(panel);

    panel.querySelector('#enetedu-speed').addEventListener('change', (e) => {
      CONFIG.playbackRate = Number(e.target.value);
      saveConfig();
      findVideos().forEach((v) => {
        v.dataset.autoStudySig = '';
        applyVideoSettings(v, true);
      });
      log('倍速已改为', CONFIG.playbackRate + 'x');
      updateStatus();
    });

    panel.querySelector('#enetedu-muted').addEventListener('change', (e) => {
      CONFIG.muted = e.target.checked;
      saveConfig();
      findVideos().forEach((v) => {
        v.dataset.autoStudySig = '';
        applyVideoSettings(v, true);
      });
      log(CONFIG.muted ? '已开启静音' : '已关闭静音');
      updateStatus();
    });

    panel.querySelector('#enetedu-auto-next').addEventListener('change', (e) => {
      CONFIG.autoNext = e.target.checked;
      saveConfig();
    });

    panel.querySelector('#enetedu-auto-recover').addEventListener('change', (e) => {
      CONFIG.autoRecover = e.target.checked;
      saveConfig();
    });

    panel.querySelector('#enetedu-toggle').addEventListener('click', () => {
      state.enabled = !state.enabled;
      panel.querySelector('#enetedu-toggle').textContent = state.enabled ? '暂停脚本' : '继续脚本';
      updateStatus();
    });

    panel.querySelector('#enetedu-next-now').addEventListener('click', () => {
      state.lastNextClickAt = 0;
      clickNextLesson(true);
      updateStatus();
    });
  }

  function updateStatus(video) {
    const status = document.getElementById('enetedu-auto-status');
    if (!status) return;

    const main = video || getMainVideo(findVideos());
    const muteText = CONFIG.muted ? '静音' : '有声';
    const runText = state.enabled ? '运行中' : '已暂停';

    if (!main) {
      status.textContent = `${runText} · 等待视频加载`;
      return;
    }

    const actualRate = main.playbackRate || CONFIG.playbackRate;
    const rateText = actualRate === CONFIG.playbackRate
      ? `${CONFIG.playbackRate}x`
      : `${CONFIG.playbackRate}x(实际${actualRate.toFixed(1)}x)`;
    const progress = main.duration
      ? `${Math.floor(main.currentTime)}/${Math.floor(main.duration)}s`
      : '加载中';

    status.textContent = `${runText} · ${rateText} · ${muteText} · ${progress}`;
  }

  function unlockAutoplayOnce() {
    findVideos().forEach((video) => applyVideoSettings(video, true));
  }

  function whenBodyReady(callback) {
    if (document.body) {
      callback();
      return;
    }
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      observer.disconnect();
      callback();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function start() {
    log('脚本已启动 v1.3.3 · 全浏览器兼容 · 16 倍速 / 自动下一节');
    whenBodyReady(createPanel);

    setInterval(() => {
      tick();
    }, CONFIG.checkIntervalMs);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tick();
    });

    document.addEventListener('click', unlockAutoplayOnce, { once: true, capture: true });
    document.addEventListener('touchstart', unlockAutoplayOnce, { once: true, capture: true });

    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
