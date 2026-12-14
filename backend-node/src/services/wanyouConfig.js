const DEFAULT_WANYOU_BASE_URL = 'https://lxmone.xyz/v1';
const DEFAULT_WANYOU_CATALOG_URL = 'https://lxmone.xyz/api/v1/docs/model-catalog';

const NATIVE_ASSETS_MODELS = new Set([
  'seedance2.5-480',
  'seedance2.5-480s',
  'seedance2.5-720',
  'seedance2.5-720s',
  'seedance2.5-720c',
]);

const H3_TIER_MODELS = new Set([
  'minimax-h3-8s',
  'minimax-h3-15s',
  'minimax-h3-20s',
  'minimax-h3-30s',
  'minimax-h3-b',
  'minimax-h3-c',
]);

const SECONDS_VIDEO_MODELS = new Set([
  ...H3_TIER_MODELS,
  'seedance2.5h',
  'seedance2.5v',
  'seedance2.5n',
  'omni-flash-720p',
]);

const PROTOCOL_B_VIDEO_MODELS = new Set([
  'seedance-2-0-fast-hc',
  'seedance-2-0-hc',
  'seedance-2-0-mini-hc',
  'seedance-2-5-hc',
  'minimax-h3-b',
  'minimax-h3-c',
  'grok-imagine-video-1.5-fast',
  'grok-imagine-video-1.5-lite',
  'grok-imagine-video-1.5（按次）',
]);

const SEEDANCE_20_STANDARD_MODELS = new Set([
  'seedance-2.0',
  'seedance-2.0-fast',
  'seedance-2.0-mini',
  'seedance-2.0-g',
  'seedance-2.0-fast-g',
  'seedance-2.0-mini-g',
]);

const PREFERRED_MODELS_BY_PURPOSE = {
  video: [
    'seedance2.5-720s',
    'seedance2.5-480s',
    'seedance-2.0',
    'seedance-2.0-fast',
    'seedance-2.0-mini',
    'sd2.0-720p',
    'seedance2.5-720c',
    'seedance2.5h',
    'wan3.0-video',
    'wan3.0-video-s',
    'minimax-h3-8s',
    'minimax-h3-15s',
    'minimax-h3-30s',
    'omni-flash-720p',
  ],
  image: [
    'gpt-image-2',
    'gpt-image-2.6',
    'seedream-5.0-pro',
    'nano-banana-3',
    'nana-banana-2.1',
  ],
  language: [
    'deepseek-v4.1-flash',
    'qwen3.8-max',
    'glm-5.3',
    'kimi-k3.1-pro',
    'claude-sonnet-5-5',
    'gpt-6.2-sol',
  ],
};

function isWanyouUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'lxmone.xyz' || host.endsWith('.lxmone.xyz');
  } catch (_) {
    return false;
  }
}

function isWanyouConfig(configOrUrl) {
  if (!configOrUrl) return false;
  if (typeof configOrUrl === 'string') return isWanyouUrl(configOrUrl);
  const provider = String(configOrUrl.provider || '').trim().toLowerCase();
  const proto = String(configOrUrl.api_protocol || '').trim().toLowerCase();
  if (provider === 'wanyou' || proto === 'wanyou') return true;
  return isWanyouUrl(configOrUrl.base_url);
}

function catalogUrlFromBase(baseUrl) {
  const raw = String(baseUrl || '').trim();
  if (!raw) return DEFAULT_WANYOU_CATALOG_URL;
  try {
    const parsed = new URL(raw);
    return `${parsed.origin}/api/v1/docs/model-catalog`;
  } catch (_) {
    return DEFAULT_WANYOU_CATALOG_URL;
  }
}

function serviceTypeToCatalogPurpose(serviceType) {
  const st = String(serviceType || '').trim().toLowerCase();
  if (st === 'video') return 'video';
  if (st === 'image' || st === 'storyboard_image') return 'image';
  if (st === 'text') return 'language';
  return '';
}

/**
 * Filter live lxmone.xyz catalog entries strictly by `available === true` and service_type purpose,
 * keeping flagship models first while surfacing any newly added models automatically.
 */
function filterWanyouCatalogModels(rawModels, serviceType) {
  const purpose = serviceTypeToCatalogPurpose(serviceType);
  const list = Array.isArray(rawModels) ? rawModels : [];
  const names = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (item.available !== true) continue;
    const name = String(item.name || '').trim();
    if (!name || seen.has(name)) continue;
    if (purpose && String(item.purpose || '').trim().toLowerCase() !== purpose) continue;
    seen.add(name);
    names.push(name);
  }
  const preferred = PREFERRED_MODELS_BY_PURPOSE[purpose] || [];
  const ordered = [
    ...preferred.filter((m) => seen.has(m)),
    ...names.filter((m) => !preferred.includes(m)),
  ];
  return ordered;
}

function ensureSeedancePromptTags(prompt, imageCount) {
  const text = String(prompt || '').trim();
  const missing = [];
  for (let i = 1; i <= imageCount; i += 1) {
    const re = new RegExp(`@(image|图)\\s*${i}\\b|@(image|图)${i}`, 'i');
    if (!re.test(text)) missing.push(`@image${i}`);
  }
  if (missing.length === 0) return text;
  const prefix = `Using ${missing.join(', ')} as reference, `;
  return text ? `${prefix}${text}` : `${prefix}preserve subject appearance with natural motion.`;
}

function stripDataUrlPrefix(ref) {
  const s = String(ref || '').trim();
  if (s.startsWith('data:') && s.includes(',')) {
    return s.slice(s.indexOf(',') + 1).replace(/\s/g, '');
  }
  return s;
}

function resolveWanyouVideoEndpoint(model, configuredEndpoint) {
  const custom = String(configuredEndpoint || '').trim();
  const normalizedCustom = custom ? (custom.startsWith('/') ? custom : '/' + custom) : '';
  if (normalizedCustom && normalizedCustom !== '/videos') {
    return normalizedCustom;
  }
  const lower = String(model || '').trim().toLowerCase();
  if (PROTOCOL_B_VIDEO_MODELS.has(lower)) {
    return '/videos/generations';
  }
  return '/videos';
}

function buildWanyouVideoBody({
  model,
  prompt,
  duration,
  aspect_ratio,
  resolution,
  imageRefs = [],
  firstFrameUrl = null,
  lastFrameUrl = null,
}) {
  const name = String(model || 'seedance2.5-720s').trim();
  const lower = name.toLowerCase();
  const durNum = Math.max(2, Math.min(30, Math.round(Number(duration) || 8)));
  const ratio = String(aspect_ratio || '9:16').trim() || '9:16';

  const refs = [];
  const pushRef = (val) => {
    const s = String(val || '').trim();
    if (s && !refs.includes(s)) refs.push(s);
  };
  if (firstFrameUrl) pushRef(firstFrameUrl);
  for (const r of imageRefs || []) pushRef(r);

  // 1. Seedance 2.5 Native Assets group (raw base64 / URL in assets[] + @imageN tags)
  if (NATIVE_ASSETS_MODELS.has(lower)) {
    const assets = refs.map((ref) => {
      if (/^https?:\/\//i.test(ref)) {
        return { category: 'image', url: ref };
      }
      return { category: 'image', data_base64: stripDataUrlPrefix(ref) };
    });
    if (assets.length === 0) {
      throw new Error(
        `Model '${name}' requires at least 1 reference image (first frame or storyboard reference image).`
      );
    }
    return {
      model: name,
      prompt: ensureSeedancePromptTags(prompt, assets.length),
      duration: durNum,
      size: ratio,
      assets,
    };
  }

  // 2. MiniMax H3 tier models (first_frame + last_frame + native audio)
  if (H3_TIER_MODELS.has(lower)) {
    const body = {
      model: name,
      prompt: String(prompt || '').trim(),
      seconds: lower === 'minimax-h3-30s' ? 30 : durNum,
      aspect_ratio: ratio,
      generate_audio: true,
      ...(resolution ? { resolution: String(resolution) } : {}),
    };
    if (firstFrameUrl && lastFrameUrl && lastFrameUrl !== firstFrameUrl) {
      body.first_frame = firstFrameUrl;
      body.last_frame = lastFrameUrl;
    } else if (refs.length > 0) {
      body.reference_images = refs;
    }
    return body;
  }

  // 3. Seedance 2.0 standard A-series (4-15s, optional first_frame + last_frame except mini)
  if (SEEDANCE_20_STANDARD_MODELS.has(lower)) {
    const clampedDur = Math.max(4, Math.min(15, durNum));
    const body = {
      model: name,
      prompt: String(prompt || '').trim(),
      duration: clampedDur,
      aspect_ratio: ratio,
      ...(resolution ? { resolution: String(resolution) } : {}),
    };
    const supportsFirstLast = !lower.includes('mini');
    if (supportsFirstLast && firstFrameUrl && lastFrameUrl && lastFrameUrl !== firstFrameUrl) {
      body.first_frame = firstFrameUrl;
      body.last_frame = lastFrameUrl;
    } else if (refs.length > 0) {
      body.reference_images = refs;
    }
    return body;
  }

  // 4. Wan 3.0 & general /v1/videos (and Protocol B /videos/generations) async video models
  const durationKey = PROTOCOL_B_VIDEO_MODELS.has(lower)
    ? 'duration_seconds'
    : (SECONDS_VIDEO_MODELS.has(lower) ? 'seconds' : 'duration');
  const body = {
    model: name,
    prompt: String(prompt || '').trim(),
    [durationKey]: durNum,
    aspect_ratio: ratio,
    ...(resolution ? { resolution: String(resolution) } : {}),
  };
  if (refs.length > 0) {
    body.reference_images = refs;
  }
  return body;
}

module.exports = {
  DEFAULT_WANYOU_BASE_URL,
  DEFAULT_WANYOU_CATALOG_URL,
  NATIVE_ASSETS_MODELS,
  H3_TIER_MODELS,
  PROTOCOL_B_VIDEO_MODELS,
  isWanyouUrl,
  isWanyouConfig,
  catalogUrlFromBase,
  serviceTypeToCatalogPurpose,
  filterWanyouCatalogModels,
  ensureSeedancePromptTags,
  resolveWanyouVideoEndpoint,
  buildWanyouVideoBody,
};
