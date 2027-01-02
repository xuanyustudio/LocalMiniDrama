export const XINDU_PROVIDER_ID = 'xindu'
export const XINDU_PROVIDER_NAME = '星渡 Xindu'
export const XINDU_BASE_URL = 'https://xindu.xyz/v1'
export const XINDU_API_KEY_URL = 'https://xindu.xyz'

export const MODELHUB_PROVIDER_ID = 'modelhub'
export const MODELHUB_PROVIDER_NAME = 'ModelHub'
export const MODELHUB_BASE_URL = 'https://modelhub.cc'
export const MODELHUB_API_KEY_URL = 'https://modelhub.cc/quick-start?utm_source=localminidrama&utm_medium=oss_plugin'

export const MODELHUB_VIDEO_MODELS = [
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
]

export const AIAPI_NETWORK_PROVIDER_ID = 'aiapi-network'
export const AIAPI_NETWORK_PROVIDER_NAME = 'AI API (aiapi.network)'
export const AIAPI_NETWORK_BASE_URL = 'https://api.aiapi.network/v1'
export const AIAPI_NETWORK_API_KEY_URL = 'https://aiapi.network/keys'

export const AIAPI_NETWORK_TEXT_MODELS = [
  'deepseek-v4.1-flash',
  'glm-5.3-flash',
]

export const XINDU_TEXT_MODELS = [
  'deepseek-v3.2',
  'gpt-5.4',
  'gpt-5.4-mini',
  'claude-sonnet-4-6',
  'claude-opus-4-6',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
]

export const VOIGHT_PROVIDER_ID = 'voight'
export const VOIGHT_PROVIDER_NAME = 'Voight'
export const VOIGHT_BASE_URL = 'https://gateway.voight.xyz/v1'
export const VOIGHT_API_KEY_URL = 'https://dashboard.voight.xyz/keys'

export const VOIGHT_TEXT_MODELS = [
  'qwen/qwen4-35b-a3b',
  'qwen/qwen3.8-27b',
  'z-ai/glm-5.4',
  'z-ai/glm-5.3-flash',
]

export const PROVIDER_API_KEY_URLS = {
  xindu: XINDU_API_KEY_URL,
  openai: 'https://platform.openai.com/api-keys',
  volcengine: 'https://console.volcengine.com/ark',
  volces: 'https://console.volcengine.com/ark',
  volc: 'https://console.volcengine.com/ark',
  gemini: 'https://aistudio.google.com/apikey',
  google: 'https://aistudio.google.com/apikey',
  deepseek: 'https://platform.deepseek.com/api_keys',
  qwen: 'https://bailian.console.aliyun.com/',
  qwen_image: 'https://bailian.console.aliyun.com/',
  dashscope: 'https://bailian.console.aliyun.com/',
  agnes: 'https://platform.agnes-ai.com/settings/apiKeys',
  openrouter: 'https://openrouter.ai/keys',
  wanyou: 'https://lxmone.xyz',
  cheap_seedance2: 'https://workbench.ohmybb.xyz/',
  kling: 'https://app.klingai.com/cn/dev/console/api-key',
  klingai: 'https://app.klingai.com/cn/dev/console/api-key',
  minimax: 'https://platform.minimaxi.com/',
  minimax_h3: 'https://platform.minimaxi.com/',
  xai: 'https://console.x.ai/',
  grok: 'https://console.x.ai/',
  imagineart: 'https://www.imagine.art/api',
  loopling: 'https://loopling.ai/developers/keys?lang=zh',
  modelhub: MODELHUB_API_KEY_URL,
  voight: VOIGHT_API_KEY_URL,
  [AIAPI_NETWORK_PROVIDER_ID]: AIAPI_NETWORK_API_KEY_URL,
}

export function isModelHubHostUrl(urlStr) {
  const raw = String(urlStr || '').trim()
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    if (parsed.port && parsed.port !== '443') return false
    const host = parsed.hostname.toLowerCase()
    return host === 'modelhub.cc' || host === 'api.modelhub.cc'
  } catch {
    return false
  }
}

export function isXinduHostUrl(urlStr) {
  const raw = String(urlStr || '').trim()
  if (!raw) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    if (parsed.port && parsed.port !== '443') return false
    const host = parsed.hostname.toLowerCase()
    return host === 'xindu.xyz' || host.endsWith('.xindu.xyz')
  } catch {
    return false
  }
}

/** 从其他厂商切换到 AI API 时返回 true：表单里的旧 Key 属于其他厂商，不能发给 AI API。 */
export function shouldClearApiKeyForProvider(providerId, currentBaseUrl) {
  if (providerId !== AIAPI_NETWORK_PROVIDER_ID) return false
  try {
    return new URL(currentBaseUrl).hostname !== new URL(AIAPI_NETWORK_BASE_URL).hostname
  } catch {
    return true
  }
}

export function sanitizeExternalHttpUrl(rawUrl) {
  const raw = String(rawUrl || '').trim()
  if (!raw) return ''
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return ''
    return parsed.toString()
  } catch {
    return ''
  }
}

/**
 * 根据当前选中或保存的厂商 ID / Base URL 返回安全的获取 API Key 链接（仅允许 http/https）。
 */
export function getProviderApiKeyUrl(provider, baseUrl = '') {
  const id = String(provider || '').trim().toLowerCase()
  if (id && Object.prototype.hasOwnProperty.call(PROVIDER_API_KEY_URLS, id)) {
    const mapped = PROVIDER_API_KEY_URLS[id]
    // Xindu 严格保持纯主页 https://xindu.xyz（无末尾斜杠或追踪参数）
    if (id === XINDU_PROVIDER_ID) return XINDU_API_KEY_URL
    return sanitizeExternalHttpUrl(mapped) ? mapped : ''
  }
  if (isXinduHostUrl(baseUrl)) {
    return XINDU_API_KEY_URL
  }
  if (isModelHubHostUrl(baseUrl)) {
    return MODELHUB_API_KEY_URL
  }
  return ''
}
