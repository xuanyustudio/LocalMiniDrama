const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { testConnection, fetchRemoteModels } = require('../src/services/aiConfigService');

const presetPath = path.join(__dirname, '../../各大平台中转站配置/Voight-海外.json');

describe('Voight preset', () => {
  it('ships one opt-in text config without a real key', () => {
    const configs = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
    assert.equal(configs.length, 1);
    const [config] = configs;
    assert.equal(config.service_type, 'text');
    assert.equal(config.api_protocol, 'openai');
    assert.equal(config.base_url, 'https://gateway.voight.xyz/v1');
    assert.equal(config.api_key, 'your_voight_api_key');
    assert.equal(config.is_default, false);
    assert.ok(config.model.includes(config.default_model));
  });

  it('checks the key with a chat request and reports the server error', async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      calls.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) });
      return Response.json({ error: { message: 'Invalid API key' } }, { status: 401 });
    });
    const [config] = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
    await assert.rejects(
      testConnection({ ...config, api_key: 'vk_bad', model: config.default_model }),
      /401.*Invalid API key/
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://gateway.voight.xyz/v1/chat/completions');
    assert.equal(calls[0].auth, 'Bearer vk_bad');
    assert.equal(calls[0].body.model, 'qwen/qwen4-35b-a3b');
  });

  it('loads model ids from the live list format', async (t) => {
    let requested;
    t.mock.method(globalThis, 'fetch', async (url) => {
      requested = String(url);
      return Response.json({
        object: 'list',
        data: [
          { id: 'qwen/qwen4-35b-a3b', object: 'model', owned_by: 'voight', context_length: 131072 },
          { id: 'z-ai/glm-5.4', object: 'model', owned_by: 'voight', context_length: 1000000 },
        ],
      });
    });
    const result = await fetchRemoteModels({
      service_type: 'text',
      provider: 'voight',
      base_url: 'https://gateway.voight.xyz/v1',
    });
    assert.equal(requested, 'https://gateway.voight.xyz/v1/models');
    assert.deepEqual(result.models, ['qwen/qwen4-35b-a3b', 'z-ai/glm-5.4']);
  });
});
