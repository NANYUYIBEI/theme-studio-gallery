# Theme Studio for Antigravity (Monorepo)

All-in-one Antigravity 主题换肤插件 + Cloudflare Pages 社区图库与审核后台（标准 Monorepo + GitHub Actions CI/CD）。

- **在线社区图库（国内免代理直连）**：https://theme-studio-cloud.pages.dev
- **最新版插件下载**：https://github.com/NANYUYIBEI/theme-studio-gallery/releases/latest
- **审核与版权下架后台**：https://theme-studio-cloud.pages.dev/admin

## 目录结构

```text
.
├── .github/workflows/
│   ├── release-plugin.yml   # 打 v* Tag 自动校验、打包 ZIP 并发布 GitHub Release
│   └── deploy-cloud.yml     # cloud/ 变更推送到 main 自动部署 Cloudflare Pages
├── plugin/                  # Antigravity Theme Studio 插件源码（支持一键 OTA 在线更新）
├── cloud/                   # Cloudflare Pages 静态图库前端 + _worker.js API + D1 Schema
└── themes/                  # 社区投稿壁纸存储目录（由 Cloud Worker 自动管理）
```

## 标准发布与维护流程

### 1. 发布新版本插件（用户端自动收到 `⬆️` 更新提示）
1. 修改 `plugin/` 代码，并将 `plugin/plugin.json` 中的 `"version"` 升级（例如 `"2.2.0"`）。
2. 提交并打 Tag 推送：
   ```bash
   git add plugin/
   git commit -m "feat: upgrade to v2.2.0"
   git tag v2.2.0
   git push origin main --tags
   ```
3. GitHub Actions 自动完成校验、打包 `theme-studio-v2.2.0.zip` 并发布 Release；所有已安装用户的面板打开后会自动亮起 **`⬆️ v2.2.0`** 一键热更新。

### 2. 自动部署云端图库（可选）
在 GitHub 仓库 `Settings → Secrets and variables → Actions` 中添加：
- `CLOUDFLARE_API_TOKEN`（Cloudflare Pages 写入权限）
- `CLOUDFLARE_ACCOUNT_ID`（`a180298450a84e6fd5b8c75881cbec41`）

配置后，每次修改 `cloud/` 推送到 `main` 分支都会自动部署到 `https://theme-studio-cloud.pages.dev`。

## 免责声明
本仓库 `themes/` 目录及社区图库中所有壁纸与主题均由用户自行上传分享，仅供个人桌面美化与学习交流，版权归原作者所有。如发现任何侵权或违规内容，请在图库页面点击「举报 / 申请下架」或发邮件至 `wenjie4530@gmail.com`，我们将在核实后第一时间下架并删除存储文件。
