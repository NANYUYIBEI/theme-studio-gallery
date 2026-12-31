# Theme Studio Cloud (Cloudflare Workers + R2 + D1)

面向 Antigravity `Theme Studio` 插件的社区主题素材库后端（附独立网页预览站 + 审核/版权下架后台）。

## 5 分钟免费部署步骤

1. **安装依赖并登录 Cloudflare**
   ```bash
   cd /Users/wenjie/.gemini/antigravity/scratch/theme-studio-cloud
   npm install
   npx wrangler login
   ```
2. **创建 D1 数据库与 R2 存储桶**
   ```bash
   npx wrangler d1 create theme-studio-db
   # 把终端输出的 database_id 填进 wrangler.toml 的 database_id 字段
   npx wrangler r2 bucket create theme-studio-assets
   ```
3. **初始化数据库表结构**
   ```bash
   npm run db:init
   ```
4. **设置管理员审核密码并部署上线**
   ```bash
   npx wrangler secret put ADMIN_TOKEN
   npm run deploy
   ```
5. **接入 `Theme Studio` 插件**
   - 部署完成后会得到你的专属地址（如 `https://theme-studio-cloud.<你的子域>.workers.dev`）。
   - 打开 Antigravity 的 `Theme Studio` 插件 → **`🌐 社区`** 标签页 → 填入该地址保存，即可浏览、一键应用、用户投稿和侵权举报。
   - 访问 `https://<你的地址>/admin` 输入 `ADMIN_TOKEN` 即可审核新投稿与一键下架侵权素材。
