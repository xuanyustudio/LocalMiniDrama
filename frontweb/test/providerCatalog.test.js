import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  XINDU_PROVIDER_ID,
  XINDU_PROVIDER_NAME,
  XINDU_BASE_URL,
  XINDU_API_KEY_URL,
  XINDU_TEXT_MODELS,
  MODELHUB_PROVIDER_ID,
  MODELHUB_PROVIDER_NAME,
  MODELHUB_BASE_URL,
  MODELHUB_API_KEY_URL,
  MODELHUB_VIDEO_MODELS,
  VOIGHT_BASE_URL,
  VOIGHT_API_KEY_URL,
  VOIGHT_TEXT_MODELS,
  AIAPI_NETWORK_PROVIDER_ID,
  AIAPI_NETWORK_PROVIDER_NAME,
  AIAPI_NETWORK_BASE_URL,
  AIAPI_NETWORK_API_KEY_URL,
  AIAPI_NETWORK_TEXT_MODELS,
  getProviderApiKeyUrl,
  isXinduHostUrl,
  isModelHubHostUrl,
  sanitizeExternalHttpUrl,
  shouldClearApiKeyForProvider,
} from '../src/utils/providerCatalog.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

test('Xindu catalog exposes verified models, base URL, and pure homepage API key link', () => {
  assert.equal(XINDU_PROVIDER_ID, 'xindu')
  assert.equal(XINDU_PROVIDER_NAME, '星渡 Xindu')
  assert.equal(XINDU_BASE_URL, 'https://xindu.xyz/v1')
  assert.equal(XINDU_API_KEY_URL, 'https://xindu.xyz')
  assert.equal(XINDU_API_KEY_URL.includes('?'), false)
  assert.equal(XINDU_API_KEY_URL.includes('/docs'), false)
  assert.deepEqual(XINDU_TEXT_MODELS, [
    'deepseek-v3.2',
    'gpt-5.4',
    'gpt-5.4-mini',
    'claude-sonnet-4-6',
    'claude-opus-4-6',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
  ])
})

test('getProviderApiKeyUrl resolves Xindu and major presets safely and blocks non-http schemes', () => {
  assert.equal(getProviderApiKeyUrl('xindu'), 'https://xindu.xyz')
  assert.equal(getProviderApiKeyUrl('XINDU', 'https://xindu.xyz/v1'), 'https://xindu.xyz')
  assert.equal(getProviderApiKeyUrl('custom', 'https://xindu.xyz/v1'), 'https://xindu.xyz')
  assert.equal(getProviderApiKeyUrl('custom', 'https://xindu.xyz.evil.com/v1'), '')
  assert.equal(getProviderApiKeyUrl('openrouter'), 'https://openrouter.ai/keys')
  assert.equal(getProviderApiKeyUrl('loopling'), 'https://loopling.ai/developers/keys?lang=zh')
  assert.equal(
    getProviderApiKeyUrl('modelhub'),
    'https://modelhub.cc/quick-start?utm_source=localminidrama&utm_medium=oss_plugin'
  )
  assert.equal(
    getProviderApiKeyUrl('custom', 'https://modelhub.cc'),
    'https://modelhub.cc/quick-start?utm_source=localminidrama&utm_medium=oss_plugin'
  )
  assert.equal(getProviderApiKeyUrl('custom', 'https://modelhub.cc.evil.com'), '')
  assert.equal(isXinduHostUrl('https://xindu.xyz/v1'), true)
  assert.equal(isXinduHostUrl('http://xindu.xyz/v1'), false)
  assert.equal(isModelHubHostUrl('https://modelhub.cc'), true)
  assert.equal(isModelHubHostUrl('https://api.modelhub.cc/v1'), true)
  assert.equal(isModelHubHostUrl('http://modelhub.cc'), false)
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), '')
})

test('ModelHub catalog exposes verified Seedance 2.6/2.5/2.0 models, base URL, and attributed API key link', () => {
  assert.equal(MODELHUB_PROVIDER_ID, 'modelhub')
  assert.equal(MODELHUB_PROVIDER_NAME, 'ModelHub')
  assert.equal(MODELHUB_BASE_URL, 'https://modelhub.cc')
  assert.equal(
    MODELHUB_API_KEY_URL,
    'https://modelhub.cc/quick-start?utm_source=localminidrama&utm_medium=oss_plugin'
  )
  assert.ok(MODELHUB_VIDEO_MODELS.includes('seedance-2.6-flash'))
  assert.ok(MODELHUB_VIDEO_MODELS.includes('seedance-2.6'))
  assert.ok(MODELHUB_VIDEO_MODELS.includes('seedance-2.5-flash'))
  assert.ok(MODELHUB_VIDEO_MODELS.includes('seedance-2.5'))
  assert.ok(MODELHUB_VIDEO_MODELS.includes('seedance-2.0-mini'))

  const vuePath = path.resolve(__dirname, '..', 'src', 'components', 'AIConfigContent.vue')
  const vue = fs.readFileSync(vuePath, 'utf-8')
  assert.ok(vue.includes('{ id: MODELHUB_PROVIDER_ID, name: MODELHUB_PROVIDER_NAME, models: MODELHUB_VIDEO_MODELS }'))
  assert.ok(vue.includes("if (p === 'modelhub') return MODELHUB_BASE_URL"))
  assert.ok(vue.includes('value="modelhub"'))
})

test('AI API (aiapi.network) is a text option that matches its preset and links to the key page', () => {
  assert.equal(AIAPI_NETWORK_PROVIDER_NAME, 'AI API (aiapi.network)')
  assert.equal(AIAPI_NETWORK_API_KEY_URL, 'https://aiapi.network/keys')
  assert.equal(getProviderApiKeyUrl('aiapi-network'), AIAPI_NETWORK_API_KEY_URL)

  const presetPath = path.resolve(__dirname, '..', '..', '各大平台中转站配置', 'AIAPI-海外.json')
  const [preset] = JSON.parse(fs.readFileSync(presetPath, 'utf-8'))
  assert.equal(preset.provider, AIAPI_NETWORK_PROVIDER_ID)
  assert.equal(preset.base_url, AIAPI_NETWORK_BASE_URL)
  assert.deepEqual(preset.model, AIAPI_NETWORK_TEXT_MODELS)

  const vuePath = path.resolve(__dirname, '..', 'src', 'components', 'AIConfigContent.vue')
  const vue = fs.readFileSync(vuePath, 'utf-8')
  assert.ok(vue.includes('{ id: AIAPI_NETWORK_PROVIDER_ID, name: AIAPI_NETWORK_PROVIDER_NAME, icon: aiapiNetworkLogo, models: AIAPI_NETWORK_TEXT_MODELS }'))
  assert.ok(vue.includes('if (p === AIAPI_NETWORK_PROVIDER_ID) return AIAPI_NETWORK_BASE_URL'))
})

test('switching to AI API clears a key entered for another provider and keeps its own', () => {
  assert.equal(shouldClearApiKeyForProvider('aiapi-network', 'https://api.openai.com/v1'), true)
  assert.equal(shouldClearApiKeyForProvider('aiapi-network', ''), true)
  assert.equal(shouldClearApiKeyForProvider('aiapi-network', AIAPI_NETWORK_BASE_URL), false)
  assert.equal(shouldClearApiKeyForProvider('openai', 'https://api.deepseek.com/v1'), false)

  const vuePath = path.resolve(__dirname, '..', 'src', 'components', 'AIConfigContent.vue')
  const vue = fs.readFileSync(vuePath, 'utf-8').replaceAll('\r\n', '\n')
  assert.ok(vue.includes(
    "if (shouldClearApiKeyForProvider(providerId, form.value.base_url)) form.value.api_key = ''\n  form.value.base_url = getBaseUrlForProvider"
  ))
})

test('AIConfigContent.vue wires Xindu option, brand SVG logo, and clickable Get API Key link', () => {
  const svgPath = path.resolve(__dirname, '..', 'src', 'assets', 'providers', 'xindu.svg')
  const svg = fs.readFileSync(svgPath, 'utf-8')
  assert.ok(svg.includes('<svg') && svg.includes('#F26322'))

  const vuePath = path.resolve(__dirname, '..', 'src', 'components', 'AIConfigContent.vue')
  const vue = fs.readFileSync(vuePath, 'utf-8')
  assert.ok(vue.includes("import xinduLogo from '@/assets/providers/xindu.svg'"))
  assert.ok(vue.includes('id: XINDU_PROVIDER_ID, name: XINDU_PROVIDER_NAME, icon: xinduLogo, models: XINDU_TEXT_MODELS'))
  assert.ok(vue.includes(':href="currentProviderApiKeyUrl" target="_blank" rel="noopener noreferrer"'))
  assert.ok(vue.includes("if (p === 'xindu') return XINDU_BASE_URL"))
})

test('Voight preset matches the importable config and is wired in AIConfigContent.vue', () => {
  const root = path.resolve(__dirname, '..')
  const [config] = JSON.parse(
    fs.readFileSync(path.resolve(root, '..', '各大平台中转站配置', 'Voight-海外.json'), 'utf-8')
  )
  assert.equal(config.base_url, VOIGHT_BASE_URL)
  assert.deepEqual(config.model, VOIGHT_TEXT_MODELS)
  assert.equal(getProviderApiKeyUrl('voight'), VOIGHT_API_KEY_URL)

  const vue = fs.readFileSync(path.resolve(root, 'src', 'components', 'AIConfigContent.vue'), 'utf-8')
  assert.ok(vue.includes('id: VOIGHT_PROVIDER_ID, name: VOIGHT_PROVIDER_NAME, icon: voightLogo, models: VOIGHT_TEXT_MODELS'))
  assert.ok(vue.includes("if (p === 'voight') return VOIGHT_BASE_URL"))
  assert.ok(vue.includes("voight: 'openai'"))
})
