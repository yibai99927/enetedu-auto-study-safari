# Enetedu 自动刷课 — Safari 篡改猴

本目录提供适配 **Safari + Tampermonkey** 的用户脚本。

脚本文件：`enetedu-auto-study.user.js`

---

## 安装步骤

### 1. 安装 Tampermonkey

1. 在 Mac App Store 安装 **[Tampermonkey for Safari](https://apps.apple.com/app/tampermonkey/id1482490089)**
2. 打开 **Safari → 设置 → 扩展**，启用 **Tampermonkey**
3. 授予对 `enetedu.com` 的访问权限（建议设为「始终允许」）

### 2. 导入脚本

1. 点击 Safari 工具栏 **Tampermonkey** 图标
2. 选择 **创建新脚本**，或 **管理面板 → 实用工具 → 从文件导入**
3. 粘贴或导入 `enetedu-auto-study.user.js` 的全部内容
4. 保存（Cmd+S）

### 3. 验证

1. 访问课程页面，例如：
   - `https://www.enetedu.com/edu/.../personalCenter/MyCourse/...`
   - `https://onlinenew.enetedu.com/...`
2. 页面右下角应出现 **「Enetedu 自动刷课」** 浮层
3. 打开 Safari **开发 → 显示 JavaScript 控制台**，应看到 `[EneteduAuto] 脚本已启动 (Safari 兼容版)`

---

## Safari 使用注意

1. **自动播放策略**：Safari 要求视频静音才能自动播放。脚本已默认静音 + 16 倍速；若首次未播放，在页面上 **点击一次** 即可解锁。
2. **后台标签页**：Safari 会节流后台标签的定时器。切回标签页时脚本会自动补检并续播。
3. **无需 GM API**：脚本使用 `@grant none`，不依赖 `GM_xmlhttpRequest` 等油猴专有接口。
4. **匹配范围**：脚本在以下地址生效：
   - `https://www.enetedu.com/edu/*`
   - `https://onlinenew.enetedu.com/*`
   - `*://*.enetedu.com/edu/*`

---

## 故障排查

| 现象 | 处理 |
|------|------|
| 浮层不出现 | 确认 Tampermonkey 已启用、脚本开关打开、当前 URL 匹配 `enetedu.com` |
| 视频不自动播放 | 在页面任意位置点击一次；确认视频区域已加载 |
| 脚本未注入 | Safari 设置 → 扩展 → 将 Tampermonkey 权限改为「始终允许」 |
| 倍速无效 | 部分站点限制最高倍速，可在脚本 `CONFIG.playbackRate` 中改为 `1.5` |

---

## 文件说明

```
safari/
├── README.md                    # 安装说明
└── enetedu-auto-study.user.js   # Safari 兼容脚本
```
