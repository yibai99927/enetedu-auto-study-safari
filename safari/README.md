# 安装说明

脚本文件：`enetedu-auto-study.user.js`

支持 **Chrome / Edge / Firefox / Safari**，需安装 Tampermonkey 或 Violentmonkey。

---

## 方式一：Greasy Fork 安装（推荐）

1. 打开 Greasy Fork 上的脚本页面
2. 点击 **「安装此脚本」**
3. 浏览器会自动唤起脚本管理器完成安装

---

## 方式二：手动导入

### Chrome / Edge

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)
2. 点击扩展图标 → **管理面板 → 实用工具 → 从文件导入**
3. 选择或粘贴 `enetedu-auto-study.user.js` 的内容
4. 保存

### Firefox

1. 安装 Tampermonkey 或 Violentmonkey
2. 打开管理面板，新建脚本并粘贴代码
3. 保存

### Safari

1. 在 Mac App Store 安装 [Tampermonkey for Safari](https://apps.apple.com/app/tampermonkey/id1482490089)
2. 打开 **Safari → 设置 → 扩展**，启用 Tampermonkey
3. 授予对 `enetedu.com` 的访问权限（建议「始终允许」）
4. 导入 `enetedu-auto-study.user.js` 并保存

---

## 验证安装

1. 访问课程页面，例如：
   - `https://www.enetedu.com/edu/.../personalCenter/MyCourse/...`
   - `https://onlinenew.enetedu.com/...`
2. 页面右下角应出现 **「网培自动刷课」** 浮层
3. 打开浏览器控制台，应看到 `[EneteduAuto] 脚本已启动 v1.2.4`

---

## 使用注意

1. **自动播放**：脚本默认静音 + 16 倍速。Safari 首次可能需要点击页面一次解锁播放。
2. **后台标签**：Safari 会节流后台标签，切回时会自动续播。
3. **倍速限制**：若显示 `16x(实际2.0x)`，说明平台限制了最高倍速，可在浮层中调低。
4. **生效范围**：
   - `https://www.enetedu.com/edu/*`
   - `https://onlinenew.enetedu.com/*`
   - `*://*.enetedu.com/edu/*`

---

## 故障排查

| 现象 | 处理 |
|------|------|
| 浮层不出现 | 确认扩展已启用、脚本开关打开、URL 匹配 `enetedu.com` |
| 视频不自动播放 | 点击页面任意位置；确认视频已加载 |
| 脚本未注入 | 检查扩展权限是否为「始终允许」 |
| 倍速无效 | 平台可能限制倍速，尝试 8x 或 10x |
