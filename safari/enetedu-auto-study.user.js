// ==UserScript==
// @name         全国高校教师网络培训中心 · 自动刷课助手
// @namespace    https://github.com/yibai99927/enetedu-auto-study-userscript
// @version      1.3.2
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

  function forEachAccessibleDocument(callback, root = document) {
    callback(root);
    root.querySelectorAll('iframe').forEach((iframe) => {
      try {
        const doc = iframe.contentDocument;
        if (doc) forEachAccessibleDocument(callback, doc);
      } catch {
        /* 跨域 iframe 跳过 */
      }
    });
  }

  function findVideos() {
    const videos = [];
    forEachAccessibleDocument((doc) => {
      doc.querySelectorAll('video').forEach((video) => {
        if (video.offsetParent !== null || video.clientWidth > 0 || video.readyState > 0) {
          videos.push(video);
        }
      });
    });
    return videos;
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
      log('视频播放结束，尝试切换下一节');
      state.lastNextClickAt = 0;
      setTimeout(() => clickNextLesson(true), 600);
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
    if (hasNextStepOverlay()) return true;
    if (isCurrentChapterCompleted()) return true;
    if (!video || !video.duration || Number.isNaN(video.duration)) return false;
    return video.ended || video.currentTime >= video.duration - CONFIG.nearEndThreshold;
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
  }

  function normalizeText(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function clickByText(texts, options = {}) {
    const { exact = false, root = null } = options;
    let clicked = false;

    const search = (doc) => {
      if (clicked) return;
      const candidates = doc.querySelectorAll(
        'button, a, span, div[role="button"], .el-button, .btn, li, .el-tree-node__content'
      );
      for (const el of candidates) {
        const text = normalizeText(el.innerText || el.textContent);
        if (!text) continue;
        const matched = exact
          ? texts.includes(text)
          : texts.some((t) => text.includes(t));
        if (!matched) continue;
        if (!isVisible(el)) continue;
        simulateClick(el);
        log('已点击:', text);
        clicked = true;
        return;
      }
    };

    if (root) {
      search(root);
    } else {
      forEachAccessibleDocument(search);
    }
    return clicked;
  }

  const NEXT_STEP_TEXTS = ['下一部', '下一步'];

  function hasNextStepOverlay() {
    let found = false;
    forEachAccessibleDocument((doc) => {
      if (found) return;
      doc.querySelectorAll('button, .el-button, a, [role="button"], .btn').forEach((el) => {
        const text = normalizeText(el.innerText || el.textContent);
        if (NEXT_STEP_TEXTS.includes(text) && isVisible(el)) {
          found = true;
        }
      });
    });
    return found;
  }

  function clickNextStepButton() {
    let clicked = false;
    forEachAccessibleDocument((doc) => {
      if (clicked) return;
      for (const selector of ['button', '.el-button', 'a', '[role="button"]', '.btn', 'div', 'span']) {
        const candidates = doc.querySelectorAll(selector);
        for (const el of candidates) {
          const text = normalizeText(el.innerText || el.textContent);
          if (!NEXT_STEP_TEXTS.includes(text)) continue;
          if (!isVisible(el)) continue;
          simulateClick(el);
          log(`已点击「${text}」按钮`);
          clicked = true;
          return;
        }
      }
    });
    return clicked;
  }

  function isCompletedText(text) {
    return /\[?\s*100\s*%\]?|已完成|已学完|学习完成/.test(text || '');
  }

  function getChapterProgressText(item) {
    if (!item) return '';
    const span = item.querySelector('span[id^="courseware_"], span');
    return (span?.innerText || span?.textContent || item.innerText || '').trim();
  }

  function isCurrentPlayingChapter(item) {
    if (!item) return false;
    const bg = getComputedStyle(item).backgroundColor;
    if (bg === 'rgb(204, 197, 197)' || bg === '#ccc5c5') return true;
    const style = item.getAttribute('style') || '';
    return /background/i.test(style);
  }

  function getEneteduChapterItems() {
    return Array.from(document.querySelectorAll('.classcenter-chapter2 ul li'));
  }

  function getCurrentEneteduChapter(items = getEneteduChapterItems()) {
    return items.find((item) => isCurrentPlayingChapter(item)) || null;
  }

  function simulateClick(el) {
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    el.click();
    return true;
  }

  function activateChapterItem(item) {
    if (!item) return false;

    const onclick = item.getAttribute('onclick') || '';
    const hrefMatch = onclick.match(/location\.href\s*=\s*['"]([^'"]+)['"]/);
    if (hrefMatch?.[1]) {
      log('通过 onclick 跳转下一节');
      window.location.href = hrefMatch[1];
      return true;
    }

    const link = item.querySelector('a[href]');
    if (link?.href) {
      log('通过链接跳转下一节');
      window.location.href = link.href;
      return true;
    }

    const clickable = item.querySelector('.el-tree-node__content, a, span') || item;
    simulateClick(clickable);
    log('已点击章节项:', getChapterProgressText(item).slice(0, 32));
    return true;
  }

  function clickEneteduNextChapter() {
    const items = getEneteduChapterItems();
    if (!items.length) return false;

    const current = getCurrentEneteduChapter(items);
    const currentIdx = current ? items.indexOf(current) : -1;
    const currentProgress = getChapterProgressText(current);
    const currentDone = isCompletedText(currentProgress);

    if (current && currentDone) {
      for (let i = currentIdx + 1; i < items.length; i += 1) {
        if (!isCompletedText(getChapterProgressText(items[i]))) {
          return activateChapterItem(items[i]);
        }
      }
    }

    if (currentIdx >= 0) {
      for (let i = currentIdx + 1; i < items.length; i += 1) {
        if (!isCompletedText(getChapterProgressText(items[i]))) {
          return activateChapterItem(items[i]);
        }
      }
    }

    const unfinished = items.find((item) => !isCompletedText(getChapterProgressText(item)));
    if (unfinished && unfinished !== current) {
      return activateChapterItem(unfinished);
    }

    return false;
  }

  function isCurrentChapterCompleted() {
    const current = getCurrentEneteduChapter();
    if (!current) return false;
    return isCompletedText(getChapterProgressText(current));
  }

  function clickNextLesson(force = false) {
    if (!CONFIG.autoNext) return false;
    const now = Date.now();
    if (!force && now - state.lastNextClickAt < 4000) return false;

    if (clickNextStepButton()) {
      state.lastNextClickAt = now;
      resetStuckState();
      return true;
    }

    if (clickEneteduNextChapter()) {
      state.lastNextClickAt = now;
      resetStuckState();
      return true;
    }

    const nextTexts = [
      '下一部', '下一步', '下一节', '下一集', '下一讲', '下一个', '继续学习', '下一课时', '下一章', '下一条',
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
    clickByText(['知道了', '我知道了', '关闭', '确定', '继续播放', '继续学习', '跳过', '确认']);
    document.querySelectorAll(
      '.el-dialog__close, .close, .modal-close, .layui-layer-btn0, .sweet-alert .confirm, .sa-button-container .confirm'
    ).forEach((el) => {
      if (el.offsetParent !== null) el.click();
    });

    forEachAccessibleDocument((doc) => {
      doc.querySelectorAll('.layui-layer-btn0, #questionid~div button').forEach((el) => {
        if (el.offsetParent === null && el.clientHeight === 0) return;
        const text = (el.innerText || el.textContent || '').trim();
        if (text === '确定' || text === '确认') simulateClick(el);
      });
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

    tryResume(mainVideo);
    recoverStuckVideo(mainVideo);

    if (mainVideo.playbackRate !== CONFIG.playbackRate) {
      mainVideo.playbackRate = CONFIG.playbackRate;
      log('平台重置了倍速，已改回', CONFIG.playbackRate + 'x');
    }

    if (isVideoFinished(mainVideo) || hasNextStepOverlay()) {
      log('当前视频已结束，尝试切换下一节');
      clickNextLesson(true);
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
      <div style="font-weight:600;margin-bottom:8px;">网培自动刷课 v1.3.2</div>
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
    log('脚本已启动 v1.3.2 · 全浏览器兼容 · 16 倍速 / 自动下一节');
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
