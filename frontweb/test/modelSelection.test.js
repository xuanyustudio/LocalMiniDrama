import test from 'node:test'
import assert from 'node:assert/strict'

import { getSelectableModels } from '../src/utils/modelSelection.js'

const configs = [
  {
    id: 1,
    service_type: 'text',
    is_active: true,
    is_default: true,
    model: ['deepseek-v4-flash', 'deepseek-v4-pro'],
    default_model: 'deepseek-v4-flash',
  },
  {
    id: 2,
    service_type: 'text',
    is_active: true,
    is_default: false,
    model: ['qwen-plus'],
    default_model: 'qwen-plus',
  },
]

test('uses default active config models when no config is selected', () => {
  assert.deepEqual(getSelectableModels(configs, 'text', null), [
    'deepseek-v4-flash',
    'deepseek-v4-pro',
  ])
})

test('uses selected config models when config is selected', () => {
  assert.deepEqual(getSelectableModels(configs, 'text', 2), ['qwen-plus'])
})

test('falls back to the configured default when the model list has no usable IDs', () => {
  for (const model of [[], ['  '], '', ' ,， ', null]) {
    const config = { ...configs[0], model, default_model: ' custom-model ' }
    assert.deepEqual(getSelectableModels([config], 'text', config.id), ['custom-model'])
  }
  const empty = { ...configs[0], model: [], default_model: '  ' }
  assert.deepEqual(getSelectableModels([empty], 'text', null), [])
})

test('keeps explicit model choices without appending a stale default', () => {
  const item = { ...configs[0], model: 'a，b, c', default_model: 'old' }
  assert.deepEqual(getSelectableModels([item], 'text', null), ['a', 'b', 'c'])
})
