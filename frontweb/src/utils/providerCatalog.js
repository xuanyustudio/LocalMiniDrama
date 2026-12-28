export const XINDU_PROVIDER_ID = 'xindu'
export const XINDU_PROVIDER_NAME = '星渡 Xindu'
export const XINDU_BASE_URL = 'https://xindu.xyz/v1'
export const XINDU_API_KEY_URL = 'https://xindu.xyz'

export const XINDU_TEXT_MODELS = [
  'deepseek-v3.2',
  'gpt-5.4',
  'gpt-5.4-mini',
  'claude-sonnet-4-6',
  'claude-opus-4-6',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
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
  return ''
}
