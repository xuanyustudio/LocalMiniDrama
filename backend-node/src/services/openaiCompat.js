'use strict';

const { StringDecoder } = require('string_decoder');

const XINDU_PROVIDER_ID = 'xindu';
const DEFAULT_XINDU_BASE_URL = 'https://xindu.xyz/v1';
const XINDU_API_KEY_URL = 'https://xindu.xyz';
const XINDU_TEXT_MODELS = [
  'deepseek-v3.2',
  'gpt-5.4',
  'gpt-5.4-mini',
  'claude-sonnet-4-6',
  'claude-opus-4-6',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
];

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SENSITIVE_HEADER_RE = /^(authorization|cookie|proxy-authorization|x-api-key)$/i;
const INACTIVE_MODEL_STATUSES = new Set(['deprecated', 'disabled', 'offline', 'retired', 'unavailable']);

/**
 * 严格校验官方星渡 (Xindu) HTTPS 域名（含官方子域），
 * 拒绝 lookalike 域名（如 xindu.xyz.evil.com）、user@host 凭据欺骗、非 HTTPS 或非 443 端口。
 */
function isXinduUrl(urlStr) {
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
  const host = parsed.hostname.toLowerCase();
  return host === 'xindu.xyz' || host.endsWith('.xindu.xyz');
}

function isXinduConfig(configOrUrl) {
  if (!configOrUrl) return false;
  if (typeof configOrUrl === 'string') return isXinduUrl(configOrUrl);
  const provider = String(configOrUrl.provider || '').trim().toLowerCase();
  if (provider === XINDU_PROVIDER_ID) return true;
  return isXinduUrl(configOrUrl.base_url);
}

/**
 * 清洗 API Key：剔除首尾空白、换行符与用户误粘贴的 "Bearer " 前缀，
 * 避免 Node http.request 因控制字符抛 ERR_INVALID_CHAR 或发送 "Bearer Bearer ..." 导致 401。
 */
function normalizeBearerApiKey(rawKey) {
  if (rawKey == null) return '';
  let cleaned = String(rawKey).replace(/[\r\n]+/g, '').trim();
  cleaned = cleaned.replace(/^bearer\s+/i, '').trim();
  return cleaned;
}

/**
 * 规范化 OpenAI 兼容 Base URL：去除首尾空白、末尾斜杠，以及用户误粘进 Base URL 的 /chat/completions 后缀。
 */
function normalizeOpenAiBaseUrl(baseUrl) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(base)) {
    base = base.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
  }
  return base;
}

/**
 * 拼接 OpenAI 兼容 Chat Completions 请求地址：
 * - 若 base_url 已含 /chat/completions 且未自定义其他 endpoint，不重复追加；
 * - 若 base_url 已以 /v1 结尾且 endpoint 以 /v1/ 开头，自动去重重叠的 /v1。
 */
function buildOpenAiChatUrl(baseUrl, endpoint) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  let ep = String(endpoint || '').trim();
  if (!ep) ep = '/chat/completions';
  if (!ep.startsWith('/')) ep = '/' + ep;

  if (/\/chat\/completions$/i.test(base) && /\/chat\/completions$/i.test(ep)) {
    if (ep.toLowerCase() === '/chat/completions') {
      return base;
    }
    base = base.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
  }

  if (/\/v1$/i.test(base) && /^\/v1\//i.test(ep)) {
    ep = ep.slice(3);
  }
  return base + ep;
}

/**
 * 识别网关在 HTTP 200 JSON 或 SSE 帧内返回的 {"error": ...} 错误信封。
 * 当响应已包含非空 choices 时不视为错误信封。
 */
function extractOpenAiErrorEnvelope(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (Array.isArray(payload.choices) && payload.choices.length > 0) return null;
  const err = payload.error;
  if (err == null || err === false) return null;
  if (typeof err === 'string') {
    const msg = err.trim();
    return msg || null;
  }
  if (typeof err === 'object') {
    const rawMsg = err.message ?? err.msg ?? err.detail ?? '';
    const code = err.code ?? err.type ?? '';
    const msg = typeof rawMsg === 'string' ? rawMsg.trim() : '';
    const codeStr = typeof code === 'string' || typeof code === 'number' ? String(code).trim() : '';
    if (msg && codeStr && !msg.toLowerCase().includes(codeStr.toLowerCase())) {
      return `${msg} (${codeStr})`;
    }
    if (msg) return msg;
    if (codeStr) return codeStr;
    try {
      const serialized = JSON.stringify(err);
      return serialized && serialized !== '{}' ? serialized : 'Unknown upstream error';
    } catch (_) {
      return 'Unknown upstream error';
    }
  }
  return String(err);
}

/**
 * 创建增量 OpenAI SSE 流式解析器：
 * - 使用 StringDecoder 解码跨 TCP 分片的 UTF-8 多字节中文字符，防止出现 U+FFFD 乱码；
 * - 流结束（finish）时自动冲刷未以 \n 结尾的尾部 data: 帧，避免 JSON 模式末尾括号丢失；
 * - 捕获 HTTP 200 流内 data: {"error": ...} 与非流式 JSON {"error": ...} 错误并抛出明确异常；
 * - 当推理模型仅流式输出 reasoning_content 时兜底保留文本。
 */
function createOpenAiSseParser(onProgress = null) {
  const decoder = new StringDecoder('utf8');
  let accumulated = '';
  let reasoningAccumulated = '';
  let sseBuffer = '';
  let rawBody = '';
  let firstToken = true;

  function processLine(line) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let evt;
    try {
      evt = JSON.parse(data);
    } catch (_) {
      return;
    }
    const errMsg = extractOpenAiErrorEnvelope(evt);
    if (errMsg) {
      throw new Error(`HTTP 200 upstream error: ${errMsg}`);
    }
    const choice = evt.choices?.[0];
    const delta = choice?.delta?.content;
    if (typeof delta === 'string' && delta.length > 0) {
      if (firstToken) {
        firstToken = false;
        if (onProgress) onProgress(0, 'first_token', '');
      }
      accumulated += delta;
      if (onProgress) onProgress(accumulated.length, null, accumulated);
      return;
    }
    const reasoningDelta = choice?.delta?.reasoning_content;
    if (typeof reasoningDelta === 'string' && reasoningDelta.length > 0) {
      reasoningAccumulated += reasoningDelta;
    }
  }

  function push(chunk) {
    const text = Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk ?? '');
    if (!text) return;
    rawBody += text;
    sseBuffer += text;
    const lines = sseBuffer.split('\n');
    sseBuffer = lines.pop();
    for (const line of lines) {
      processLine(line);
    }
  }

  function finish() {
    const tail = decoder.end();
    if (tail) {
      rawBody += tail;
      sseBuffer += tail;
    }
    if (sseBuffer.trim()) {
      const remaining = sseBuffer;
      sseBuffer = '';
      processLine(remaining);
    } else {
      sseBuffer = '';
    }

    if (!accumulated && rawBody.trim()) {
      try {
        const json = JSON.parse(rawBody);
        const errMsg = extractOpenAiErrorEnvelope(json);
        if (errMsg) {
          throw new Error(`HTTP 200 upstream error: ${errMsg}`);
        }
        const content =
          json.choices?.[0]?.message?.content ||
          json.choices?.[0]?.message?.reasoning_content ||
          '';
        if (typeof content === 'string' && content) {
          accumulated = content;
          if (onProgress) onProgress(accumulated.length, 'first_token', accumulated);
        }
      } catch (err) {
        if (err && String(err.message || '').startsWith('HTTP 200 upstream error:')) {
          throw err;
        }
      }
    }

    if (!accumulated && reasoningAccumulated) {
      accumulated = reasoningAccumulated;
      if (onProgress) onProgress(accumulated.length, 'first_token', accumulated);
    }

    return accumulated;
  }

  return { push, finish };
}

/**
 * 安全跟随重定向的 fetch 包装：
 * 同源重定向保留请求头；跨源（origin 变化）重定向自动剥离 Authorization / Cookie / X-API-Key，防止密钥泄露。
 */
async function fetchWithSafeRedirects(inputUrl, init = {}, fetchImpl = fetch, maxRedirects = 5) {
  let currentUrl = String(inputUrl);
  const initialOrigin = new URL(currentUrl).origin;
  let currentMethod = init.method || 'GET';
  let currentBody = init.body;
  let currentHeaders = { ...(init.headers || {}) };

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetchImpl(currentUrl, {
      ...init,
      method: currentMethod,
      body: currentBody,
      headers: currentHeaders,
      redirect: 'manual',
    });
    if (!res || !REDIRECT_STATUSES.has(res.status)) {
      return res;
    }
    const location =
      (typeof res.headers?.get === 'function' && res.headers.get('location')) ||
      res.headers?.location ||
      '';
    if (!location) {
      return res;
    }
    if (hop >= maxRedirects) {
      throw new Error(`重定向次数过多 (>${maxRedirects})`);
    }
    const nextUrl = new URL(location, currentUrl);
    if (nextUrl.protocol !== 'https:' && nextUrl.protocol !== 'http:') {
      throw new Error(`不支持的重定向协议: ${nextUrl.protocol}`);
    }
    if (nextUrl.origin !== initialOrigin) {
      const stripped = {};
      for (const [k, v] of Object.entries(currentHeaders)) {
        if (!SENSITIVE_HEADER_RE.test(k)) {
          stripped[k] = v;
        }
      }
      currentHeaders = stripped;
    }
    if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === 'POST')) {
      currentMethod = 'GET';
      currentBody = undefined;
    }
    currentUrl = nextUrl.toString();
  }
  throw new Error(`重定向次数过多 (>${maxRedirects})`);
}

/**
 * 解析 OpenAI 兼容 /v1/models 响应体：
 * - 拦截 HTTP 200 {"error": ...} 软错误信封并抛出可读异常；
 * - 自动过滤明确标记为下线/不可用的条目（available===false / deprecated===true / deprecated_at / status=offline 等）。
 */
function parseOpenAiModelsPayload(body) {
  const errMsg = extractOpenAiErrorEnvelope(body);
  if (errMsg) {
    throw new Error(errMsg);
  }
  const rawList = Array.isArray(body?.data)
    ? body.data
    : (Array.isArray(body?.models) ? body.models : []);
  const seen = new Set();
  const models = [];
  for (const item of rawList) {
    if (item && typeof item === 'object') {
      if (item.available === false || item.deprecated === true || Boolean(item.deprecated_at)) {
        continue;
      }
      const status = String(item.status || '').trim().toLowerCase();
      if (status && INACTIVE_MODEL_STATUSES.has(status)) {
        continue;
      }
    }
    const id = typeof item === 'string' ? item.trim() : String(item?.id || item?.name || '').trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      models.push(id);
    }
  }
  return models;
}

module.exports = {
  XINDU_PROVIDER_ID,
  DEFAULT_XINDU_BASE_URL,
  XINDU_API_KEY_URL,
  XINDU_TEXT_MODELS,
  isXinduUrl,
  isXinduConfig,
  normalizeBearerApiKey,
  normalizeOpenAiBaseUrl,
  buildOpenAiChatUrl,
  extractOpenAiErrorEnvelope,
  createOpenAiSseParser,
  fetchWithSafeRedirects,
  parseOpenAiModelsPayload,
};
