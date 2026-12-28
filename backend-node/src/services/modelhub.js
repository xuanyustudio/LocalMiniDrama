// ModelHub 统一视频接口：https://modelhub.cc/quick-start
const { normalizeBearerApiKey } = require('./openaiCompat');

const DEFAULT_BASE_URL = 'https://modelhub.cc';
const ALLOWED_HOSTS = new Set(['modelhub.cc', 'api.modelhub.cc']);
const MODELS_PATH = '/v1/models';
const PRICING_PATH = '/api/pricing';
const AUTH_CHECK_PATH = '/openai/v1/models';
const VIDEOS_PATH = '/v1/videos/generations';
const VIDEO_TASK_PATH = '/v1/videos/tasks';

const PREFERRED_VIDEO_MODELS = [
  'seedance-2.6-flash',
  'seedance-2.6',
  'seedance-2.5-flash',
  'seedance-2.5',
  'seedance-2.0-mini',
  'seedance-2.0-fast',
  'seedance-2.0',
  'happywan',
  'happywan-prime',
  'kling-4.5-preview',
];

const SUPPORTED_RATIOS = new Set(['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']);

function parseModelHubUrl(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_HOSTS.has(host)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function isNativePath(pathname) {
  const clean = String(pathname || '').replace(/\/+$/, '');
  return clean === '' || clean === '/v1' || clean === VIDEOS_PATH;
}

function isModelHubHostUrl(urlStr) {
  const parsed = parseModelHubUrl(urlStr);
  if (!parsed) return false;
  return isNativePath(parsed.pathname);
}

function isModelHub(config) {
  if (!config) return false;
  const proto = String(config.api_protocol || '').trim().toLowerCase();
  const provider = String(config.provider || '').trim().toLowerCase();
  if (proto === 'modelhub') return true;
  if (!proto && provider === 'modelhub') return true;
  if (!proto && isModelHubHostUrl(config.base_url)) return true;
  return false;
}

function resolveOrigin(baseUrl) {
  const raw = String(baseUrl || '').trim();
  if (!raw) return DEFAULT_BASE_URL;
  const parsed = parseModelHubUrl(raw);
  if (!parsed || !isNativePath(parsed.pathname)) {
    throw new Error(`ModelHub 的 Base URL 须为 ${DEFAULT_BASE_URL}（或 https://api.modelhub.cc）`);
  }
  return parsed.origin;
}

class Refusal extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function extractApiErrorMessage(data, fallbackText, status) {
  const msg =
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : '') ||
    data?.message ||
    String(fallbackText || '').trim();
  if (msg) return String(msg).slice(0, 400);
  return `HTTP ${status}`;
}

async function requestJson(origin, path, init = {}, { requireAuth = false, apiKey = '' } = {}) {
  const headers = { Accept: 'application/json', ...(init.headers || {}) };
  if (requireAuth) {
    const key = normalizeBearerApiKey(apiKey);
    if (!key) throw new Refusal('ModelHub API Key 必填', 401);
    headers.Authorization = `Bearer ${key}`;
  }
  const res = await fetch(`${origin}${path}`, {
    ...init,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (_) {}
  if (res.ok && data != null) return data;
  const detail = extractApiErrorMessage(data, text, res.status);
  if ([400, 401, 402, 403, 404, 422].includes(res.status)) {
    throw new Refusal(`ModelHub 拒绝了请求（HTTP ${res.status}）：${detail}`, res.status);
  }
  const err = new Error(`HTTP ${res.status}: ${detail}`);
  err.status = res.status;
  throw err;
}

function sortVideoModels(cards) {
  const rank = new Map(PREFERRED_VIDEO_MODELS.map((id, i) => [id, i]));
  return [...cards].sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/** 公开免鉴权拉取在线模型目录（GET /v1/models） */
async function fetchModels(config = {}, serviceType = 'video') {
  const origin = resolveOrigin(config.base_url);
  const body = await requestJson(origin, MODELS_PATH, { method: 'GET' });
  const list = Array.isArray(body?.data) ? body.data : [];
  const want = String(serviceType || 'video').trim().toLowerCase();
  const targetType = want === 'image' || want === 'storyboard_image' ? 'image' : want === 'audio' ? 'audio' : 'video';
  const filtered = list.filter((m) => m && m.id && String(m.media_type || '').toLowerCase() === targetType);
  return targetType === 'video' ? sortVideoModels(filtered) : filtered;
}

async function fetchVideoModelIds(config = {}) {
  const cards = await fetchModels(config, 'video');
  return cards.map((m) => String(m.id).trim()).filter(Boolean);
}

/** 公开免鉴权拉取结构化实时计费目录（GET /api/pricing） */
async function fetchPricing(config = {}) {
  const origin = resolveOrigin(config.base_url);
  return requestJson(origin, PRICING_PATH, { method: 'GET' });
}

/** 零成本校验 API Key（GET /openai/v1/models 要求合法平台 Key） */
async function checkKey(config = {}) {
  const origin = resolveOrigin(config.base_url);
  await requestJson(origin, AUTH_CHECK_PATH, { method: 'GET' }, { requireAuth: true, apiKey: config.api_key });
}

function getParamSpec(card, name) {
  const params = Array.isArray(card?.parameters) ? card.parameters : [];
  return params.find((p) => p && p.name === name) || null;
}

function fallbackDurationRange(model) {
  const m = String(model || '').toLowerCase();
  if (/^seedance-2\.0/.test(m)) return { min: 4, max: 15 };
  if (/^seedance-2\.[56]/.test(m)) return { min: 4, max: 30 };
  if (/^(happywan|kling-4\.5)/.test(m)) return { min: 4, max: 45 };
  return { min: 4, max: 15 };
}

function normalizeDuration(model, card, wanted) {
  const spec = getParamSpec(card, 'duration');
  const accepted = (spec?.accepted_values || [])
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  const target = Number.isFinite(Number(wanted)) && Number(wanted) > 0 ? Math.round(Number(wanted)) : 5;
  if (accepted.length) {
    let closest = accepted[0];
    let bestDiff = Math.abs(target - closest);
    for (const v of accepted) {
      const diff = Math.abs(target - v);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = v;
      }
    }
    return closest;
  }
  const { min, max } = fallbackDurationRange(model);
  return Math.min(max, Math.max(min, target));
}

function normalizeAspectRatio(aspectRatio, card) {
  const raw = String(aspectRatio || '').trim();
  if (!raw) return undefined;
  const spec = getParamSpec(card, 'ratio');
  const accepted = Array.isArray(spec?.accepted_values) && spec.accepted_values.length
    ? new Set(spec.accepted_values.map((v) => String(v).trim()))
    : SUPPORTED_RATIOS;
  return accepted.has(raw) ? raw : undefined;
}

function normalizeResolution(resolution) {
  const raw = String(resolution || '').trim().toLowerCase();
  return raw || undefined;
}

function modelSupportsOmni(model, card) {
  const spec = getParamSpec(card, 'functionMode');
  const vals = Array.isArray(spec?.accepted_values) ? spec.accepted_values.map((v) => String(v).trim()) : [];
  if (vals.length) return vals.includes('omni_reference');
  return String(model || '').toLowerCase() !== 'kling-4.5-preview';
}

/** 将全能分镜常见的 @图片N / @ImageN 槽位引用转换为 ModelHub 的 @image_file_N */
function rewriteOmniPromptRefs(prompt) {
  const text = String(prompt || '');
  return text
    .replace(/@图片\s*(\d+)/g, '@image_file_$1')
    .replace(/@image\s*(\d+)/gi, '@image_file_$1');
}

function extFromMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  return 'png';
}

async function prepareMediaInput(raw, readImage, index) {
  const resolved = String((await readImage(raw)) || '').trim();
  if (/^https?:\/\//i.test(resolved)) {
    return { kind: 'url', value: resolved };
  }
  const inline = /^data:([^;,]+);base64,(.+)$/s.exec(resolved);
  if (inline) {
    const mime = inline[1].trim() || 'image/png';
    const buf = Buffer.from(inline[2], 'base64');
    return {
      kind: 'blob',
      blob: new Blob([buf], { type: mime }),
      filename: `image_${index}.${extFromMime(mime)}`,
    };
  }
  throw new Error(`读取不到图片 ${raw}`);
}

function extractTaskId(data) {
  if (!data || typeof data !== 'object') return '';
  const candidates = [
    data.task_id,
    data.id,
    data.data?.task_id,
    data.data?.id,
    data.task?.id,
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s) return s;
  }
  return '';
}

function extractVideoUrl(data) {
  if (!data || typeof data !== 'object') return '';
  const candidates = [
    data.video_url,
    data.video?.url,
    data.outputs?.video_url,
    data.outputs?.video?.url,
    Array.isArray(data.outputs?.video_urls) ? data.outputs.video_urls[0] : '',
    data.output?.video_url,
    data.output?.video?.url,
    data.result?.video_url,
    data.result?.video?.url,
    data.content?.video_url,
    data.data?.video_url,
    data.data?.video?.url,
    data.data?.outputs?.video_url,
    data.data?.result?.video_url,
    Array.isArray(data.video_urls) ? data.video_urls[0] : '',
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
  }
  return '';
}

function extractTaskFailure(data) {
  if (!data || typeof data !== 'object') return '生成失败';
  const msg =
    data.error?.message ||
    (typeof data.error === 'string' ? data.error : '') ||
    data.error_message ||
    data.failure_reason ||
    data.message ||
    '生成失败';
  return String(msg).slice(0, 400);
}

/** 提交 ModelHub 视频生成任务（POST /v1/videos/generations） */
async function generate(config, log, model, prompt, opts, readImage) {
  try {
    const origin = resolveOrigin(config.base_url);
    const key = normalizeBearerApiKey(config.api_key);
    if (!key) throw new Error('ModelHub API Key 必填');

    const cards = await fetchModels(config, 'video');
    const card = cards.find((m) => m.id === model);
    if (!card) {
      throw new Error(`当前没有在售的视频模型 ${model}，请在 AI 配置里「拉取在线模型」`);
    }

    const wantedDuration = Number(opts.duration) || 5;
    const duration = normalizeDuration(model, card, wantedDuration);
    if (duration !== wantedDuration) {
      log.info('[ModelHub] 时长按模型范围调整', { model, wanted: wantedDuration, duration });
    }

    const first = opts.first_frame_url || opts.image_url;
    const last = opts.last_frame_url;
    const refs = (opts.reference_urls || []).filter(Boolean);
    // 批量全能和自由画布会把第一张参考图同时填进首帧，此时按全能多图参考提交
    const isOmniMode = Boolean(refs.length && (!first || (!last && refs.length > 1 && refs[0] === first)));
    const supportsOmni = modelSupportsOmni(model, card);

    const fields = {
      model,
      prompt: String(prompt || ''),
      duration,
    };
    const ratio = normalizeAspectRatio(opts.aspect_ratio, card);
    if (ratio) fields.ratio = ratio;
    const resolution = normalizeResolution(opts.resolution);
    if (resolution) fields.resolution = resolution;

    const mediaInputs = [];
    if (isOmniMode) {
      if (!supportsOmni) {
        if (refs.length > 2) {
          throw new Error(`模型 ${model} 仅支持 first_last_frames（最多 2 张图片），不支持多图全能参考`);
        }
        fields.functionMode = 'first_last_frames';
      } else {
        fields.functionMode = 'omni_reference';
        fields.prompt = rewriteOmniPromptRefs(fields.prompt);
      }
      for (let i = 0; i < refs.length; i++) {
        mediaInputs.push({
          field: `image_file_${i + 1}`,
          input: await prepareMediaInput(refs[i], readImage, i + 1),
        });
      }
      if (fields.functionMode === 'omni_reference' && /^https?:\/\//i.test(String(opts.voice_reference_url || '').trim())) {
        mediaInputs.push({
          field: 'audio_file_1',
          input: { kind: 'url', value: String(opts.voice_reference_url).trim() },
        });
      }
    } else if (first || last) {
      fields.functionMode = 'first_last_frames';
      let idx = 1;
      if (first) {
        mediaInputs.push({
          field: `image_file_${idx}`,
          input: await prepareMediaInput(first, readImage, idx),
        });
        idx++;
      }
      if (last) {
        mediaInputs.push({
          field: `image_file_${idx}`,
          input: await prepareMediaInput(last, readImage, idx),
        });
      }
    } else {
      fields.functionMode = supportsOmni ? 'omni_reference' : 'first_last_frames';
    }

    const useMultipart = mediaInputs.some((m) => m.input.kind === 'blob');
    let init;
    if (useMultipart) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) form.append(k, String(v));
      }
      for (const { field, input } of mediaInputs) {
        if (input.kind === 'blob') {
          form.append(field, input.blob, input.filename);
        } else {
          form.append(field, input.value);
        }
      }
      init = { method: 'POST', body: form };
    } else {
      const payload = { ...fields };
      for (const { field, input } of mediaInputs) {
        payload[field] = input.value;
      }
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      };
    }

    const data = await requestJson(origin, VIDEOS_PATH, init, { requireAuth: true, apiKey: key });
    const directUrl = extractVideoUrl(data);
    if (directUrl) return { video_url: directUrl };
    const taskId = extractTaskId(data);
    if (!taskId) {
      return { error: 'ModelHub 返回内容缺少 task_id' };
    }
    return { task_id: taskId };
  } catch (e) {
    return { error: `ModelHub 任务未提交：${e.message}` };
  }
}

/** 轮询 ModelHub 视频任务（GET /v1/videos/tasks/:taskId） */
async function poll(db, log, config, videoGenId, taskId, maxAttempts = 300, intervalMs = 10000) {
  let origin;
  let key;
  try {
    origin = resolveOrigin(config.base_url);
    key = normalizeBearerApiKey(config.api_key);
    if (!key) throw new Error('ModelHub API Key 必填');
  } catch (e) {
    return { error: e.message };
  }

  const attempts = Math.max(1, Number(maxAttempts) || 300);
  const waitMs = Math.max(1, Number(intervalMs) || 10000);
  const taskPath = `${VIDEO_TASK_PATH}/${encodeURIComponent(String(taskId || '').trim())}`;

  for (let i = 0; i < attempts; i++) {
    try {
      const data = await requestJson(origin, taskPath, { method: 'GET' }, { requireAuth: true, apiKey: key });
      const status = String(data?.status || data?.data?.status || '').trim().toLowerCase();

      if (status === 'completed' || status === 'succeeded' || status === 'success' || status === 'done') {
        const videoUrl = extractVideoUrl(data);
        if (videoUrl) {
          log.info('[ModelHub] 任务完成', { video_gen_id: videoGenId, task_id: taskId });
          return { video_url: videoUrl };
        }
        return { error: `ModelHub 任务 ${taskId} 已完成，但未返回成片 URL` };
      }

      if (status === 'failed' || status === 'error' || status === 'rejected') {
        return { error: `ModelHub 生成失败（预占积分将自动退还）：${extractTaskFailure(data)}` };
      }

      if (status === 'cancelled' || status === 'canceled') {
        return { error: 'ModelHub 任务已取消（预占积分将自动退还）' };
      }
    } catch (e) {
      if (e instanceof Refusal && [401, 403, 404].includes(e.status)) {
        return { error: e.message };
      }
      log.warn('[ModelHub] 轮询暂无结果，稍后重试', { video_gen_id: videoGenId, task_id: taskId, error: e.message });
    }

    if (i + 1 < attempts) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  return { error: `ModelHub 任务 ${taskId} 尚未结束，请稍后点「继续查询」` };
}

module.exports = {
  DEFAULT_BASE_URL,
  PREFERRED_VIDEO_MODELS,
  isModelHubHostUrl,
  isModelHub,
  resolveOrigin,
  fetchModels,
  fetchVideoModelIds,
  fetchPricing,
  checkKey,
  rewriteOmniPromptRefs,
  normalizeDuration,
  generate,
  poll,
};
