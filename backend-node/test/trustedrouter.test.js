const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_APP_TITLE,
  DEFAULT_HTTP_REFERER,
  getOpenRouterAttributionHeaders,
} = require('../src/services/openrouterHeaders');
const { fetchRemoteModels } = require('../src/services/aiConfigService');

const presetPath = path.join(__dirname, '../../各大平台中转站配置/TrustedRouter-海外.json');

describe('TrustedRouter preset', () => {
  it('ships one opt-in text config whose default model is in its list', () => {
    const configs = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
    assert.equal(configs.length, 1);
    const [config] = configs;
    assert.equal(config.service_type, 'text');
    assert.equal(config.api_protocol, 'openai');
    assert.equal(config.base_url, 'https://api.trustedrouter.com/v1');
    assert.equal(config.is_default, false);
    assert.ok(config.model.includes(config.default_model));
    assert.deepEqual(getOpenRouterAttributionHeaders(config), {
      'HTTP-Referer': DEFAULT_HTTP_REFERER,
      'X-Title': DEFAULT_APP_TITLE,
    });
  });

  it('sends the app title only to the TrustedRouter API host', () => {
    for (const base_url of [
      'https://api.trustedrouter.com.evil.com/v1',
      'https://api.trustedrouter.com@evil.com/v1',
      'http://api.trustedrouter.com/v1',
      'https://api.openai.com/v1',
      '',
    ]) {
      assert.deepEqual(getOpenRouterAttributionHeaders({ provider: 'trustedrouter', base_url }), {}, base_url);
    }
  });

  it('loads model ids from the live list format', async (t) => {
    let requested;
    t.mock.method(globalThis, 'fetch', async (url) => {
      requested = String(url);
      return Response.json({
        data: [
          { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek: DeepSeek V4 Flash 0423', context_length: 1048576 },
          { id: 'z-ai/glm-5.4', name: 'Z.ai: GLM 5.4', context_length: 1048576 },
        ],
      });
    });
    const result = await fetchRemoteModels({
      service_type: 'text',
      provider: 'trustedrouter',
      base_url: 'https://api.trustedrouter.com/v1',
    });
    assert.equal(requested, 'https://api.trustedrouter.com/v1/models');
    assert.deepEqual(result.models, ['deepseek/deepseek-v4-flash', 'z-ai/glm-5.4']);
  });
});
