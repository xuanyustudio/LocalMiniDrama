const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_HTTP_REFERER = 'https://github.com/xuanyustudio/LocalMiniDrama';
const DEFAULT_APP_TITLE = 'LocalMiniDrama';

function parseSettingsObject(settings) {
  if (!settings) return {};
  if (typeof settings === 'object' && !Array.isArray(settings)) return settings;
  if (typeof settings === 'string') {
    try {
      const parsed = JSON.parse(settings);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
}

/**
 * 仅官方 OpenRouter HTTPS 域名（含 eu/us 等官方子域）返回 true，
 * 拒绝 lookalike 域名（openrouter.ai.evil.com）、user@host 欺骗、非 HTTPS 或非标准端口。
 */
function isOpenRouterUrl(urlStr) {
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
  return host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
}

function isOpenRouterConfig(configOrUrl) {
  if (!configOrUrl) return false;
  if (typeof configOrUrl === 'string') return isOpenRouterUrl(configOrUrl);
  const provider = String(configOrUrl.provider || '').trim().toLowerCase();
  const protocol = String(configOrUrl.api_protocol || '').trim().toLowerCase();
  if (provider === 'openrouter' || protocol === 'openrouter') return true;
  return isOpenRouterUrl(configOrUrl.base_url);
}

/** 仅 TrustedRouter 官方 HTTPS 接口域名返回 true；按 base_url 判断，改填其他地址后不再携带应用标识。 */
function isTrustedRouterConfig(configOrUrl) {
  const raw = typeof configOrUrl === 'string' ? configOrUrl : configOrUrl?.base_url;
  try {
    const { origin, username, password } = new URL(String(raw || '').trim());
    return origin === 'https://api.trustedrouter.com' && !username && !password;
  } catch (_) {
    return false;
  }
}

function getOpenRouterAttributionHeaders(configOrUrl) {
  // TrustedRouter 同样读取这两个请求头，只发送固定的应用名与仓库地址
  if (isTrustedRouterConfig(configOrUrl)) {
    return { 'HTTP-Referer': DEFAULT_HTTP_REFERER, 'X-Title': DEFAULT_APP_TITLE };
  }
  if (!isOpenRouterConfig(configOrUrl)) return {};
  const settings = typeof configOrUrl === 'object' ? parseSettingsObject(configOrUrl.settings) : {};
  const referer =
    String(settings.http_referer || process.env.OPENROUTER_HTTP_REFERER || DEFAULT_HTTP_REFERER).trim() ||
    DEFAULT_HTTP_REFERER;
  const title =
    String(settings.app_title || process.env.OPENROUTER_APP_TITLE || DEFAULT_APP_TITLE).trim() ||
    DEFAULT_APP_TITLE;
  return {
    'HTTP-Referer': referer,
    'X-Title': title,
  };
}

module.exports = {
  DEFAULT_OPENROUTER_BASE_URL,
  DEFAULT_HTTP_REFERER,
  DEFAULT_APP_TITLE,
  isOpenRouterUrl,
  isOpenRouterConfig,
  isTrustedRouterConfig,
  getOpenRouterAttributionHeaders,
};
