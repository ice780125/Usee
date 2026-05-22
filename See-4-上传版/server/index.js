/**
 * 本地代理：将密钥留在服务端，转发 OpenAI 兼容请求到 AIHubMix。
 * 生产环境同时托管 Vite 构建后的静态站点（dist/）。
 */
import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, "..", "dist");

/** 云平台常用 PORT；本地开发仍可用 SEE_API_PORT */
const PORT = Number(process.env.PORT || process.env.SEE_API_PORT) || 3847;
const BASE_URL = (process.env.AIHUBMIX_BASE_URL || "https://aihubmix.com/v1").replace(
  /\/$/,
  ""
);
/**
 * Authorization 头只能是 Latin-1；从 .env 原样里抽出 sk- 开头的 ASCII 密钥，
 * 避免「整段 strip 非 ASCII」把合法 key 清空（全角引号、homoglyph 等）。
 */
function normalizeApiKey(raw) {
  if (raw == null || typeof raw !== "string") return "";
  let s = raw.replace(/^\uFEFF/, "").trim();
  if (!s) return "";
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  const hashIdx = s.indexOf("#");
  if (hashIdx >= 0) s = s.slice(0, hashIdx).trim();
  const sk = s.match(/sk-[A-Za-z0-9_-]+/);
  if (sk) return sk[0];
  return s.replace(/[^\x20-\x7E]/g, "").trim();
}

const API_KEY_RAW = process.env.AIHUBMIX_API_KEY;
const API_KEY = normalizeApiKey(API_KEY_RAW);
const MODEL = process.env.AIHUBMIX_MODEL || "web-gpt-image-2";

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: "32mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, model: MODEL });
});

app.post("/api/generate", async (req, res) => {
  if (!API_KEY) {
    const hint =
      API_KEY_RAW && API_KEY_RAW.trim()
        ? "Invalid AIHUBMIX_API_KEY: use one ASCII line `AIHUBMIX_API_KEY=sk-...` with no Chinese or notes on the same line."
        : "Missing AIHUBMIX_API_KEY: create `.env` in the project root.";
    res.status(500).json({ error: hint });
    return;
  }

  const { prompt, imageDataUrl, imageDataUrls } = req.body || {};
  if (!prompt || typeof prompt !== "string") {
    res.status(400).json({ error: "Invalid prompt: expected a string." });
    return;
  }

  const trimmed = prompt.trim();
  if (!trimmed) {
    res.status(400).json({ error: "Prompt cannot be empty." });
    return;
  }

  /** @type {string[]} */
  const imageUrls = [];
  if (Array.isArray(imageDataUrls)) {
    for (const u of imageDataUrls) {
      if (typeof u === "string" && u.startsWith("data:") && imageUrls.length < 2) {
        imageUrls.push(u);
      }
    }
  }
  if (
    imageUrls.length === 0 &&
    imageDataUrl &&
    typeof imageDataUrl === "string" &&
    imageDataUrl.startsWith("data:")
  ) {
    imageUrls.push(imageDataUrl);
  }

  /** @type {Array<{ type: string; text?: string; image_url?: { url: string; detail?: string } }>} */
  const content = [];
  const imgDetailEnv = process.env.AIHUBMIX_IMAGE_DETAIL;
  function imagePart(url) {
    const image_url =
      imgDetailEnv && imgDetailEnv !== "off"
        ? { url, detail: imgDetailEnv }
        : { url };
    return { type: "image_url", image_url };
  }

  if (imageUrls.length === 0) {
    content.push({ type: "text", text: trimmed });
  } else if (imageUrls.length === 1) {
    content.push({
      type: "text",
      text: "以下是一张参考图（图1）。请结合用户指令处理，不要要求用户再上传图片。",
    });
    content.push(imagePart(imageUrls[0]));
    content.push({ type: "text", text: trimmed });
  } else {
    content.push({
      type: "text",
      text: "以下是两张参考图：先出现的为图1，后面一张为图2。请结合用户指令理解两图关系并完成创作，不要要求用户再上传图片。",
    });
    content.push(imagePart(imageUrls[0]));
    content.push({
      type: "text",
      text: "（上图即图1）",
    });
    content.push(imagePart(imageUrls[1]));
    content.push({
      type: "text",
      text: `（上图即图2）\n\n用户指令：\n${trimmed}`,
    });
  }

  const systemText =
    imageUrls.length > 0
      ? `你是图像设计与编辑助手。用户已通过接口在本条消息里上传了 ${imageUrls.length} 张参考图；你必须直接依据画面内容完成指令（如合成、替换、排版海报等），禁止回复「请上传图1/图2」或假装未收到图片。若需要生成画面，仍只输出一张最终成品图（单幅），不要组图或九宫格。`
      : "你是海报设计助手。每次请求只输出一张最终成品海报（单幅完整画面），不要组图、分镜、九宫格或多张并列预览。";

  const body = {
    model: MODEL,
    messages: [
      {
        role: "system",
        content: systemText,
      },
      { role: "user", content },
    ],
  };

  try {
    const payload = JSON.stringify(body);
    const upstream = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: Buffer.from(payload, "utf8"),
    });

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      res.status(502).json({
        error: "Upstream returned non-JSON",
        detail: text.slice(0, 500),
      });
      return;
    }

    if (!upstream.ok) {
      const msg =
        data?.error?.message ||
        data?.message ||
        `HTTP ${upstream.status}`;
      res.status(502).json({ error: msg, upstream: data });
      return;
    }

    const choice = data?.choices?.[0];
    const message = choice?.message;
    const rawContent = message?.content;

    let contentStr;
    if (typeof rawContent === "string") {
      contentStr = rawContent;
    } else if (Array.isArray(rawContent)) {
      contentStr = rawContent
        .map((part) => {
          if (part?.type === "text" && part.text) return part.text;
          if (part?.type === "image_url" && part.image_url?.url) return part.image_url.url;
          return "";
        })
        .filter(Boolean)
        .join("\n");
    } else if (rawContent != null) {
      contentStr = JSON.stringify(rawContent);
    } else {
      contentStr = "";
    }

    res.json({
      content: contentStr,
      raw: data,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

const isProd = process.env.NODE_ENV === "production";
if (isProd) {
  app.use(express.static(DIST_DIR));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.sendFile(path.join(DIST_DIR, "index.html"), (err) => {
      if (err) next(err);
    });
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[see] listening on http://0.0.0.0:${PORT}${isProd ? " (static + /api)" : " (api only — use Vite dev for UI)"}`);
});
