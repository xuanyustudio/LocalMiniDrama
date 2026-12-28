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
  getProviderApiKeyUrl,
  isXinduHostUrl,
  sanitizeExternalHttpUrl,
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
  assert.equal(isXinduHostUrl('https://xindu.xyz/v1'), true)
  assert.equal(isXinduHostUrl('http://xindu.xyz/v1'), false)
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), '')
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
