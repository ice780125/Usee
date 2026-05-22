# See — AI 图片生成

Vite + React 前端，Express 代理 AIHubMix API（密钥仅留在服务端）。

## 本地开发

```bash
npm install
cp .env.example .env   # 填入 AIHUBMIX_API_KEY=sk-...
npm run dev
```

- 前端：http://localhost:5173  
- API：http://127.0.0.1:3847（Vite 已代理 `/api`）

## 环境变量

| 变量 | 说明 |
|------|------|
| `AIHUBMIX_API_KEY` | 必填，`sk-...` |
| `AIHUBMIX_BASE_URL` | 可选，默认 `https://aihubmix.com/v1` |
| `AIHUBMIX_MODEL` | 可选，默认 `web-gpt-image-2` |
| `SEE_API_PORT` | 本地 API 端口，默认 `3847` |

## 临时部署上线

```bash
npm ci && npm run build
```

云平台（Render / Railway / Fly.io）配置：

| 项 | 值 |
|---|---|
| Build | `npm ci && npm run build` |
| Start | `npm start` |
| 环境变量 | `NODE_ENV=production`、`AIHUBMIX_API_KEY=sk-...` |

`npm start` 会在 `PORT` 上同时提供 `dist/` 静态页与 `/api/*`。

## 上传到 GitHub（控制在 100 个文件以内）

| 方式 | 文件数 |
|------|--------|
| `git push`（推荐） | **14** 个源码 |
| `npm run pack` 生成 zip 再网页上传 | **14** 个（zip 内） |
| 拖拽整个文件夹 | ❌ 5000+（含 `node_modules`） |

**不要**拖拽含 `node_modules` 的文件夹。本地可先瘦身：

```bash
npm run clean    # 删除 node_modules、dist
npm run pack     # 生成 see-upload.zip（仅源码，约 14 个文件）
```

网页上传：只上传 **`see-upload.zip`**，在 GitHub 仓库里解压或 Import。

命令行推送（最佳）：

```bash
git push -u origin main
```

已忽略、不会进仓库：`node_modules`、`dist`、`.env`。部署平台会自行 `npm ci && npm run build`。

## 平台尺寸预设

所有下拉预设定义在 **`src/canvasPresets.ts`**（抖音、小红书、淘宝、LinkedIn 等）。修改尺寸请改该文件后 `npm run build`。

## 主要文件

| 路径 | 作用 |
|------|------|
| `src/App.tsx` | 界面、生成、图库 |
| `src/canvasPresets.ts` | 输出尺寸预设 |
| `server/index.js` | API 代理 |
| `vite.config.ts` | 开发代理 `/api` |
