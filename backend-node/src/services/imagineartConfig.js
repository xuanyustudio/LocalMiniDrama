// ImagineArt API (https://api.imagine.art/v1)：Bearer 鉴权，生成类接口异步提交 + 轮询。
// 请求体为 { model, input: { ... } }，只接受 GET /models 里为该模型列出的 input 字段，多传会 400。
// 图片：POST /image/generate；视频：POST /video/generate；轮询：GET /generations/{id}/status。
// 参考图只接受公网 https URL，本地文件先走素材上传（/assets/files/uploads）换 URL。

const DEFAULT_IMAGINEART_BASE_URL = 'https://api.imagine.art/v1';
const IMAGINEART_ASSET_BASE_URL = 'https://asset.imagine.art';
// ImagineArt 各模型 prompt 上限均为 2000 字符（见 GET /models），超限直接 400，提交前截断。
const IMAGINEART_PROMPT_MAX = 2000;

function isImagineArtUrl(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  return parsed.hostname.toLowerCase() === 'api.imagine.art';
}

function isImagineArtConfig(configOrUrl) {
  if (!configOrUrl) return false;
  if (typeof configOrUrl === 'string') return isImagineArtUrl(configOrUrl);
  const provider = String(configOrUrl.provider || '').trim().toLowerCase();
  const protocol = String(configOrUrl.api_protocol || '').trim().toLowerCase();
  if (provider === 'imagineart' || protocol === 'imagineart') return true;
  return isImagineArtUrl(configOrUrl.base_url);
}

function imagineArtBase(config) {
  const raw = String(config?.base_url || DEFAULT_IMAGINEART_BASE_URL).trim().replace(/\/+$/, '');
  if (isImagineArtUrl(raw)) return raw;
  // Loopback is allowed so tests can run against a local mock server.
  // Anything else falls back to the real API host: the key must never be
  // sent to a lookalike domain just because the provider name matches.
  try {
    const parsed = new URL(raw);
    if (['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) return raw;
  } catch (_) { /* fall through to the default */ }
  return DEFAULT_IMAGINEART_BASE_URL;
}

const IMAGINEART_RATIOS = [
  ['1:1', 1],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['4:3', 4 / 3],
  ['3:4', 3 / 4],
  ['3:2', 3 / 2],
  ['2:3', 2 / 3],
  ['21:9', 21 / 9],
  ['4:5', 4 / 5],
  ['5:4', 5 / 4],
];

/** 将像素尺寸（如 1024x1792）或比例字串映射为 ImagineArt 支持的 aspect_ratio */
function mapImagineArtAspectRatio(size) {
  const raw = String(size || '').trim();
  if (!raw) return undefined;
  if (/^\d+(?:\.\d+)?:\d+$/.test(raw)) {
    return IMAGINEART_RATIOS.some(([label]) => label === raw) ? raw : undefined;
  }
  const m = /^(\d+)\s*[x*×]\s*(\d+)$/i.exec(raw);
  if (!m) return undefined;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!(w > 0 && h > 0)) return undefined;
  const target = w / h;
  let best = IMAGINEART_RATIOS[0][0];
  let bestDiff = Infinity;
  for (const [label, ratio] of IMAGINEART_RATIOS) {
    const diff = Math.abs(ratio - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = label;
    }
  }
  return best;
}

function truncatePrompt(prompt) {
  return String(prompt || '').slice(0, IMAGINEART_PROMPT_MAX);
}

/**
 * 带参考图时需要 edit 变体模型（image_urls 为必填）。
 * imagineart-2.0 自动切到 imagineart-2.0-edit；已是 *-edit 的保持不变；
 * 其他文生图模型没有 edit 变体，返回 null 让调用方报错提示换模型，避免参考图被静默丢掉。
 */
function resolveImagineArtImageModel(model, hasReferences) {
  const m = String(model || '').trim() || 'imagineart-2.0';
  if (!hasReferences) return m;
  if (/-edit$/i.test(m)) return m;
  if (m === 'imagineart-2.0') return 'imagineart-2.0-edit';
  return null;
}

function buildImagineArtImageBody({ model, prompt, size, imageUrls = [] }) {
  const aspectRatio = mapImagineArtAspectRatio(size);
  const refs = (imageUrls || []).filter(Boolean);
  return {
    model: model || 'imagineart-2.0',
    input: {
      prompt: truncatePrompt(prompt),
      ...(refs.length > 0 ? { image_urls: refs } : {}),
      ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
    },
  };
}

function normalizeImagineArtResolution(resolution, model) {
  const s = String(resolution || '').trim().toLowerCase();
  let tier = '720P';
  if (s.includes('1080') || s.includes('1920')) tier = '1080P';
  else if (s.includes('480') || s.includes('854') || s.includes('848')) tier = '480P';
  else if (s.includes('720') || s.includes('1280')) tier = '720P';
  // seedance-2.0-fast / seedance-2.0-mini 最高 720P（见 GET /models）
  if (tier === '1080P' && /seedance-2\.0-(fast|mini)/i.test(String(model || ''))) tier = '720P';
  return tier;
}

/**
 * 视频模型变体：无参考图用基础模型（如 seedance-2.0），首尾帧用 -frames 变体，
 * 多参考图用 -references 变体。已带变体后缀的模型名保持不变。
 */
function resolveImagineArtVideoModel(model, { hasFrames = false, hasReferences = false } = {}) {
  const m = String(model || '').trim() || 'seedance-2.0';
  if (/-(frames|references)$/i.test(m)) return m;
  if (hasFrames) return `${m}-frames`;
  if (hasReferences) return `${m}-references`;
  return m;
}

function buildImagineArtVideoBody({
  model,
  prompt,
  duration,
  aspect_ratio,
  resolution,
  firstFrameUrl,
  lastFrameUrl,
  referenceUrls = [],
}) {
  const refs = (referenceUrls || []).filter(Boolean);
  if (refs.length > 9) {
    throw new Error(`ImagineArt 参考图最多 9 张，收到 ${refs.length} 张`);
  }
  if (lastFrameUrl && !firstFrameUrl) {
    throw new Error('ImagineArt 尾帧需要同时提供首帧');
  }
  const hasFrames = Boolean(firstFrameUrl || lastFrameUrl);
  const resolvedModel = resolveImagineArtVideoModel(model, {
    hasFrames,
    hasReferences: !hasFrames && refs.length > 0,
  });
  const durNum = Math.round(Number(duration) || 5);
  const clampedDur = Math.max(4, Math.min(15, durNum));
  // Seedance 视频比例不含 4:5 / 5:4（那是生图比例），映射到最接近的视频比例，
  // 否则 API 会以未知取值 400。seedance-2.5 的 frames 变体只接受 adaptive。
  let ratio = mapImagineArtAspectRatio(aspect_ratio) || '16:9';
  if (ratio === '4:5') ratio = '3:4';
  if (ratio === '5:4') ratio = '4:3';
  if (/^seedance-2\.5(-flash)?-frames$/i.test(resolvedModel)) ratio = 'adaptive';
  const input = {
    prompt: truncatePrompt(prompt),
    resolution: normalizeImagineArtResolution(resolution, resolvedModel),
    duration: clampedDur,
    aspect_ratio: ratio,
  };
  if (/-frames$/i.test(resolvedModel)) {
    if (refs.length > 0 && !hasFrames) {
      throw new Error(`ImagineArt 模型 ${resolvedModel} 是首尾帧变体，不接受多参考图，请改用 references 变体`);
    }
    if (firstFrameUrl) input.image_url = firstFrameUrl;
    if (lastFrameUrl && lastFrameUrl !== firstFrameUrl) {
      // kling-2.6-pro-frames 在目录里没有 end_image_url 字段，传了会 400。
      if (/^kling-2\.6-pro-frames$/i.test(resolvedModel)) {
        throw new Error('ImagineArt 模型 kling-2.6-pro-frames 不支持尾帧');
      }
      input.end_image_url = lastFrameUrl;
    }
  } else if (/-references$/i.test(resolvedModel)) {
    if (hasFrames) {
      throw new Error(`ImagineArt 模型 ${resolvedModel} 是多参考图变体，不接受首尾帧，请改用 frames 变体`);
    }
    if (refs.length > 0) input.reference_image_urls = refs;
  }
  return { model: resolvedModel, input };
}

function firstOutputUrl(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const first = list[0];
  if (typeof first === 'string' && /^https?:\/\//i.test(first)) return first;
  if (first && typeof first === 'object') {
    const url = first.url || first.image_url || first.video_url;
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) return url;
  }
  return null;
}

function extractImagineArtImageUrl(data) {
  return firstOutputUrl(data?.data?.images) || firstOutputUrl(data?.images);
}

function extractImagineArtVideoUrl(data) {
  return firstOutputUrl(data?.data?.videos) || firstOutputUrl(data?.videos);
}

function imagineArtErrorMessage(status, raw) {
  let msg = '';
  try {
    const j = JSON.parse(raw);
    msg = j.message || j.error?.message || (typeof j.error === 'string' ? j.error : '');
  } catch (_) {
    msg = String(raw || '').slice(0, 200);
  }
  return `ImagineArt 请求失败: ${status}${msg ? ' - ' + String(msg).slice(0, 200) : ''}`;
}

/** 提交一次生成（kind: 'image' | 'video'），返回响应 data（含 id 与 status） */
async function submitImagineArtGeneration(config, kind, body, fetchImpl = fetch) {
  const base = imagineArtBase(config);
  const ep = kind === 'video' ? '/video/generate' : '/image/generate';
  const res = await fetchImpl(base + ep, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (config.api_key || ''),
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(imagineArtErrorMessage(res.status, raw));
  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    throw new Error('ImagineArt 响应解析失败: ' + raw.slice(0, 200));
  }
  return data.data || data;
}

/**
 * 轮询生成状态直到 completed / failed。图片默认 3 秒一轮、视频 5 秒一轮，
 * 最多约 10 分钟（与官方文档的轮询建议一致）。429 时等 Retry-After 再继续。
 */
async function pollImagineArtGeneration(config, id, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const intervalMs = opts.intervalMs ?? (opts.kind === 'video' ? 5000 : 3000);
  const maxAttempts = opts.maxAttempts ?? Math.ceil((10 * 60 * 1000) / intervalMs);
  const base = imagineArtBase(config);
  const url = `${base}/generations/${encodeURIComponent(id)}/status`;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0 || opts.waitFirst) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + (config.api_key || '') },
    });
    if (res.status === 429) {
      const retryAfter = Number(res.headers?.get?.('retry-after'));
      await new Promise((r) => setTimeout(r, (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 3) * 1000));
      continue;
    }
    const raw = await res.text();
    if (!res.ok) throw new Error(imagineArtErrorMessage(res.status, raw));
    let data;
    try {
      data = JSON.parse(raw);
    } catch (_) {
      throw new Error('ImagineArt 轮询响应解析失败: ' + raw.slice(0, 200));
    }
    const gen = data.data || data;
    if (gen.status === 'completed') return gen;
    if (gen.status === 'failed') {
      throw new Error('ImagineArt 生成失败' + (gen.error ? ': ' + String(gen.error).slice(0, 200) : ''));
    }
  }
  throw new Error('ImagineArt 生成超时，请稍后在 ImagineArt 控制台确认该任务状态');
}

/**
 * 把本地参考图（data URL）上传为 ImagineArt 素材，返回公网 URL。
 * 流程：创建上传 -> PUT 原始字节（签名 URL，不带 key）-> 轮询处理状态。
 */
async function uploadImagineArtReference(config, dataUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(String(dataUrl || '').trim());
  if (!m) throw new Error('ImagineArt 参考图只接受公网 https URL 或本地图片文件');
  const mime = (m[1] || 'image/png').trim();
  const buffer = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  const base = imagineArtBase(config);
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + (config.api_key || ''),
  };
  const createRes = await fetchImpl(`${base}/assets/files/uploads`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ content_type: mime, content_length: buffer.length }),
  });
  const createRaw = await createRes.text();
  if (!createRes.ok) throw new Error(imagineArtErrorMessage(createRes.status, createRaw));
  const upload = (JSON.parse(createRaw).data) || {};
  if (!upload.id || !upload.upload_url) throw new Error('ImagineArt 素材上传未返回 upload_url');
  const putRes = await fetchImpl(upload.upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': mime },
    body: buffer,
  });
  if (!putRes.ok) throw new Error(`ImagineArt 参考图上传失败: ${putRes.status}`);
  const intervalMs = opts.intervalMs ?? 2000;
  const maxAttempts = opts.maxAttempts ?? 30;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const statusRes = await fetchImpl(`${base}/assets/files/${encodeURIComponent(upload.id)}/status`, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + (config.api_key || '') },
    });
    // 处理中偶发 500，继续轮询（官方文档说明）
    if (!statusRes.ok) continue;
    const statusData = JSON.parse(await statusRes.text()).data || {};
    if (statusData.status === 'finished') {
      return `${IMAGINEART_ASSET_BASE_URL}/processed/${upload.id}`;
    }
    if (statusData.status === 'error') throw new Error('ImagineArt 参考图处理失败');
  }
  throw new Error('ImagineArt 参考图上传处理超时');
}

/** 公网 https URL 直接用；其余（data URL / 本地）走素材上传 */
async function ensureImagineArtPublicUrl(config, resolvedRef, opts = {}) {
  const raw = String(resolvedRef || '').trim();
  if (!raw) return null;
  if (/^https:\/\//i.test(raw) && !/localhost|127\.0\.0\.1/i.test(raw)) return raw;
  return uploadImagineArtReference(config, raw, opts);
}

module.exports = {
  DEFAULT_IMAGINEART_BASE_URL,
  IMAGINEART_ASSET_BASE_URL,
  IMAGINEART_PROMPT_MAX,
  isImagineArtUrl,
  isImagineArtConfig,
  imagineArtBase,
  mapImagineArtAspectRatio,
  resolveImagineArtImageModel,
  buildImagineArtImageBody,
  normalizeImagineArtResolution,
  resolveImagineArtVideoModel,
  buildImagineArtVideoBody,
  extractImagineArtImageUrl,
  extractImagineArtVideoUrl,
  submitImagineArtGeneration,
  pollImagineArtGeneration,
  uploadImagineArtReference,
  ensureImagineArtPublicUrl,
};
