'use strict';

const WORKBENCH_HOST = 'workbench.ohmybb.xyz';
const WORKBENCH_NATIVE_BASE = 'https://workbench.ohmybb.xyz/api/v1';
const WORKBENCH_OPENAI_BASE = 'https://workbench.ohmybb.xyz/api/openai';
const WORKBENCH_TEXT_MAX_OUTPUT_TOKENS = 1024;

const WORKBENCH_TEXT_MODELS = [
  'glm5.3-token-bt-2',
  'gpt5.4-token-bt-1',
  'qwen3.8-token-zz-3',
  'deepseek-flash-token-zz-4',
  'deepseek-flash-token-bt-1',
  'claude5-token-bt-6',
  'glm5.2-token-zz-1',
  'deepseek4-token-bt-1',
  'claude4-token-bt-1',
  'qwen3.8-token-bt-1',
  'deepseek4-token-zz-1',
  'kimi3-token-bt-1',
];

const WORKBENCH_IMAGE_POLICIES = {
  'gpt-image-2.6-count-fd-1': { resolutions: ['1k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '1k', default_aspect_ratio: '1:1', max_references: 9 },
  'gpt-image-2-count-fd-1': { resolutions: ['1k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '1k', default_aspect_ratio: '1:1', max_references: 9 },
  'gpt-image-2.5-count-fd-1': { resolutions: ['1k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '1k', default_aspect_ratio: '1:1', max_references: 9 },
  'qwen-image-count-mf-1': { resolutions: ['1K'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], default_resolution: '1K', default_aspect_ratio: '1:1', max_references: 3 },
  'nano-banana-2.1-count-fd-1': { resolutions: ['2k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '2k', default_aspect_ratio: '1:1', max_references: 9 },
  'kling-image-count-mf-1': { resolutions: ['1K', '2K', '4K'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'], default_resolution: '2K', default_aspect_ratio: '1:1', max_references: 10 },
  'gpt-image-2-count-fd-2': { resolutions: ['2k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '2k', default_aspect_ratio: '1:1', max_references: 9 },
  'nano-banana-2.1-count-fd-2': { resolutions: ['4k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '4k', default_aspect_ratio: '1:1', max_references: 9 },
  'seedream5.5-count-fd-1': { resolutions: ['2k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '2k', default_aspect_ratio: '1:1', max_references: 9 },
  'nano-banana-2-count-mf-1': { resolutions: ['1K', '2K', '4K'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '5:4', '4:5', '2:1', '1:2', '9:21', '5:3', '3:5', '16:10', '10:16', '7:3', '3:7'], default_resolution: '2K', default_aspect_ratio: '1:1', max_references: 9 },
  'seedream5.0-count-mf-1': { resolutions: ['1K', '2K'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '5:4', '4:5'], default_resolution: '2K', default_aspect_ratio: '1:1', max_references: 8 },
  'gpt-image-2-count-fd-3': { resolutions: ['4k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '4k', default_aspect_ratio: '1:1', max_references: 9 },
  'nano-banana-2-count-fd-1': { resolutions: ['2k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '2k', default_aspect_ratio: '1:1', max_references: 9 },
  'nano-banana-2-count-fd-2': { resolutions: ['4k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '4k', default_aspect_ratio: '1:1', max_references: 9 },
  'nanobanana-pro-count-fd-1': { resolutions: ['2k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '2k', default_aspect_ratio: '1:1', max_references: 9 },
  'gpt-image-2.6-count-fd-2': { resolutions: ['4k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '4k', default_aspect_ratio: '1:1', max_references: 9 },
  'nanobanana-pro-count-fd-2': { resolutions: ['4k'], aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'], default_resolution: '4k', default_aspect_ratio: '1:1', max_references: 9 },
};

const WORKBENCH_IMAGE_MODELS = Object.keys(WORKBENCH_IMAGE_POLICIES);

const DEFAULT_IMAGE_POLICY = {
  resolutions: ['1k'],
  aspect_ratios: ['1:1', '16:9', '9:16', '4:3', '3:4'],
  default_resolution: '1k',
  default_aspect_ratio: '1:1',
  max_references: 9,
};

function isWorkbenchOhmybbHost(baseUrl) {
  return String(baseUrl || '').toLowerCase().includes(WORKBENCH_HOST);
}

function isCheapSeedance2Provider(provider) {
  return String(provider || '').trim().toLowerCase() === 'cheap_seedance2';
}

function isWorkbenchOhmybbConfig(config) {
  return isCheapSeedance2Provider(config?.provider) || isWorkbenchOhmybbHost(config?.base_url);
}

function getWorkbenchImagePolicy(model) {
  const id = String(model || '').trim();
  return WORKBENCH_IMAGE_POLICIES[id] || DEFAULT_IMAGE_POLICY;
}

function parsePixelSize(size) {
  const raw = String(size || '').trim().toLowerCase().replace(/\s/g, '').replace('*', 'x');
  const m = raw.match(/^(\d+)x(\d+)$/);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h) return null;
  return { w, h };
}

function closestAspectRatio(width, height, allowed) {
  const ratios = Array.isArray(allowed) && allowed.length ? allowed : DEFAULT_IMAGE_POLICY.aspect_ratios;
  const target = width / height;
  let best = ratios[0];
  let bestDiff = Infinity;
  for (const ratio of ratios) {
    const parts = String(ratio).split(':').map(Number);
    if (!parts[0] || !parts[1]) continue;
    const diff = Math.abs(Math.log(target) - Math.log(parts[0] / parts[1]));
    if (diff < bestDiff) {
      best = ratio;
      bestDiff = diff;
    }
  }
  return best;
}

function resolveWorkbenchImageSpec(model, size) {
  const policy = getWorkbenchImagePolicy(model);
  const raw = String(size || '').trim();
  let aspect = policy.default_aspect_ratio || '1:1';
  if (/^\d+:\d+$/.test(raw) && policy.aspect_ratios.includes(raw)) {
    aspect = raw;
  } else {
    const pixels = parsePixelSize(raw);
    if (pixels) aspect = closestAspectRatio(pixels.w, pixels.h, policy.aspect_ratios);
  }
  let resolution = policy.default_resolution;
  const tier = raw.match(/^(\d+)\s*[kK]$/);
  if (tier) {
    const want = tier[1] + (String(policy.default_resolution).endsWith('K') ? 'K' : 'k');
    const matched = policy.resolutions.find((r) => r.toLowerCase() === want.toLowerCase());
    if (matched) resolution = matched;
  }
  return {
    resolution,
    aspect_ratio: aspect,
    max_references: policy.max_references || 9,
  };
}

function buildWorkbenchImageBody(model, prompt, size) {
  const spec = resolveWorkbenchImageSpec(model, size);
  return {
    model: String(model || WORKBENCH_IMAGE_MODELS[0]).trim(),
    prompt: prompt || '',
    n: 1,
    resolution: spec.resolution,
    aspect_ratio: spec.aspect_ratio,
    response_format: 'url',
  };
}

function applyWorkbenchChatOptions(config, body) {
  if (!body || typeof body !== 'object' || !isWorkbenchOhmybbConfig(config)) return body;
  const next = { ...body };
  const cap = WORKBENCH_TEXT_MAX_OUTPUT_TOKENS;
  if (next.max_tokens == null || Number(next.max_tokens) > cap) next.max_tokens = cap;
  if (next.max_completion_tokens != null && Number(next.max_completion_tokens) > cap) {
    next.max_completion_tokens = cap;
  }
  return next;
}

function workbenchNativeBase(config) {
  const base = String(config?.base_url || WORKBENCH_NATIVE_BASE).replace(/\/$/, '');
  if (/\/api\/openai$/i.test(base)) return WORKBENCH_NATIVE_BASE;
  return base || WORKBENCH_NATIVE_BASE;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseImageResult(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    return { error: '图片生成返回格式异常' };
  }
  const item = data.data && data.data[0];
  let imageUrl = item && (item.url || item.image_url);
  if (!imageUrl && item?.b64_json) {
    imageUrl = `data:image/png;base64,${String(item.b64_json).replace(/\s/g, '')}`;
  }
  if (!imageUrl) return { error: '未返回图片地址' };
  return { image_url: imageUrl };
}

function extractErrorMessage(raw, status) {
  let errMsg = '图片生成请求失败: ' + status;
  try {
    const errJson = JSON.parse(raw);
    const msg = errJson.error?.message || errJson.message || errJson.error;
    if (msg) errMsg += ' - ' + (typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200));
    return { errMsg, errJson };
  } catch (_) {
    if (raw) errMsg += ' - ' + String(raw).slice(0, 200);
    return { errMsg, errJson: null };
  }
}

async function pollWorkbenchImage(base, apiKey, taskId, log, imageGenId) {
  const url = `${base}/images/requests/${encodeURIComponent(taskId)}?response_format=url`;
  for (let i = 0; i < 60; i += 1) {
    await sleep(2000);
    const res = await fetch(url, {
      headers: { Authorization: 'Bearer ' + (apiKey || '') },
    });
    const raw = await res.text();
    if (res.status === 409) continue;
    if (res.status < 200 || res.status >= 300) {
      const { errMsg } = extractErrorMessage(raw, res.status);
      log?.error?.('[Workbench] 图片任务查询失败', { image_gen_id: imageGenId, task_id: taskId, status: res.status, raw: raw.slice(0, 200) });
      return { error: errMsg };
    }
    const parsed = parseImageResult(raw);
    if (!parsed.error) return parsed;
  }
  return { error: '图片生成超时，请稍后重试' };
}

async function generateWorkbenchImage(config, log, opts) {
  const {
    prompt,
    model,
    size,
    image_gen_id,
    referenceParts,
  } = opts;
  const base = workbenchNativeBase(config);
  const spec = resolveWorkbenchImageSpec(model, size);
  const parts = Array.isArray(referenceParts) ? referenceParts.filter(Boolean).slice(0, spec.max_references) : [];
  const apiKey = config?.api_key || '';
  const idempotencyKey = `img-${image_gen_id || 'x'}-${Date.now()}`;
  let resStatus = 0;
  let raw = '';
  let taskId = '';

  try {
    if (parts.length > 0) {
      const form = new FormData();
      form.append('model', String(model || WORKBENCH_IMAGE_MODELS[0]).trim());
      form.append('prompt', prompt || '');
      form.append('n', '1');
      form.append('resolution', spec.resolution);
      form.append('aspect_ratio', spec.aspect_ratio);
      const fieldName = parts.length === 1 ? 'image' : 'image[]';
      for (const part of parts) {
        form.append(fieldName, new Blob([part.buffer], { type: part.mime || 'image/png' }), part.filename || 'ref.png');
      }
      log?.info?.('[Workbench] Multipart Image Edit POST', {
        url: `${base}/images/edits`,
        model,
        resolution: spec.resolution,
        aspect_ratio: spec.aspect_ratio,
        image_gen_id,
        ref_count: parts.length,
      });
      const res = await fetch(`${base}/images/edits`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Idempotency-Key': idempotencyKey,
        },
        body: form,
      });
      resStatus = res.status;
      taskId = res.headers.get('x-task-id') || '';
      raw = await res.text();
    } else {
      const body = buildWorkbenchImageBody(model, prompt, size);
      log?.info?.('[Workbench] Image Generation POST', {
        url: `${base}/images/generations`,
        model: body.model,
        resolution: body.resolution,
        aspect_ratio: body.aspect_ratio,
        image_gen_id,
      });
      const res = await fetch(`${base}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + apiKey,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(body),
      });
      resStatus = res.status;
      taskId = res.headers.get('x-task-id') || '';
      raw = await res.text();
    }
  } catch (e) {
    log?.error?.('[Workbench] Image API network error', { image_gen_id, error: e.message });
    return { error: '图片生成网络请求失败: ' + e.message };
  }

  if (resStatus === 504) {
    let recoveryId = taskId;
    try {
      const errJson = JSON.parse(raw);
      recoveryId = errJson.error?.task_id || errJson.task_id || recoveryId;
    } catch (_) {}
    if (recoveryId) {
      log?.warn?.('[Workbench] 图片同步等待超时，改为查询原任务', { image_gen_id, task_id: recoveryId });
      return pollWorkbenchImage(base, apiKey, recoveryId, log, image_gen_id);
    }
  }

  if (resStatus < 200 || resStatus >= 300) {
    const { errMsg } = extractErrorMessage(raw, resStatus);
    log?.error?.('[Workbench] Image API failed', { image_gen_id, status: resStatus, body: String(raw).slice(0, 300) });
    return { error: errMsg };
  }

  const parsed = parseImageResult(raw);
  if (!parsed.error) return parsed;
  if (taskId) return pollWorkbenchImage(base, apiKey, taskId, log, image_gen_id);
  return parsed;
}

module.exports = {
  WORKBENCH_HOST,
  WORKBENCH_NATIVE_BASE,
  WORKBENCH_OPENAI_BASE,
  WORKBENCH_TEXT_MAX_OUTPUT_TOKENS,
  WORKBENCH_TEXT_MODELS,
  WORKBENCH_IMAGE_MODELS,
  WORKBENCH_IMAGE_POLICIES,
  isWorkbenchOhmybbHost,
  isCheapSeedance2Provider,
  isWorkbenchOhmybbConfig,
  getWorkbenchImagePolicy,
  resolveWorkbenchImageSpec,
  buildWorkbenchImageBody,
  applyWorkbenchChatOptions,
  workbenchNativeBase,
  generateWorkbenchImage,
  pollWorkbenchImage,
};
