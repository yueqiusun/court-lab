# Court Lab · 个人篮球训练动作与笔记 PWA

个人篮球训练库（Web + iOS Safari PWA），采用 **Firebase Spark 免费计划（免绑信用卡）** 纯前端零成本架构，无登录门禁，支持手机与电脑跨设备实时同步。

## 核心功能
- **动作库（Drills）**：沿用 Notion `Basketball Training` 的 8 个标签（`shooting`、`篮下`、`运球`、`球性`、`接球`、`防守`、`配合`、`recovery`）+ 独立 `FOCUS` 重点筛选；内置**主动回忆自测问答卡**（支持 `[]` 填空高亮、点击展开/一键全部展开）、结构化笔记、B站/YouTube/小红书分享文案自动解析外链、前端 Canvas 压缩 WebP 图解（`< 350 KB`）。
- **训练课表（Routines）**：将动作库条目与自定义训练项按板块编排成训练菜单（已内置整理自 Notion「自己训练」的 12 项自练课表），支持场边逐项勾选、进度条、随时点开「看要点」抽屉查看动作自测卡、以及一键重置。
- **随手记（Inbox）**：零门槛随手记录打球感悟或粘贴视频链接，后续一键**转为新动作**或**归入已有动作**（作为笔记或新自测卡）。

## 技术栈
- React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` + Firebase JS SDK v11（仅按需引入 Firestore）
- 部署：GitHub Actions → Firebase Hosting（静态托管 + `index.html` 禁缓存 + `/assets/**` 长缓存）

## 独立部署与配置（Spark 免费计划）
1. 在 [Firebase Console](https://console.firebase.google.com/?utm_source=antigravity) 新建独立项目（如 `court-lab-xxx`，保持 Spark 免费计划，不要复用旧装备库项目）。
2. 在新项目中开通 **Cloud Firestore**（Native/Enterprise 默认库即可）与 **Hosting**，并注册一个 **Web App** 获取 SDK 配置。
3. 在本仓库 **Settings → Secrets and variables → Actions** 中添加以下 Secrets：
   - `FIREBASE_SERVICE_ACCOUNT`（Firebase 项目设置 → 服务账号 → 生成新私钥 JSON 全文）
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
4. **手动发布 Firestore 安全规则**：打开 `Firebase Console → Firestore Database → 规则`，将仓库根目录 [`firestore.rules`](./firestore.rules) 全文粘贴并点击 **发布**。
5. 推送代码至 `main` 分支，GitHub Actions 会自动构建并部署到 Firebase Hosting；首次打开线上页面点击「一键导入 Notion 初始数据」即可把 29 个动作与默认自练课表写入云端。

## 本地开发
```bash
npm install
cp .env.example .env.local # 填入你的 Firebase Web App 配置（留空则自动进入本地预览模式）
npm run dev
```
