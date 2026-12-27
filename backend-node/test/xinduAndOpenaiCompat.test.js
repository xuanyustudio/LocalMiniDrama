const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const openaiCompat = require('../src/services/openaiCompat');
const aiClient = require('../src/services/aiClient');
const aiConfigService = require('../src/services/aiConfigService');

const originalHttpRequest = http.request;
const originalFetch = global.fetch;
const originalListConfigs = aiConfigService.listConfigs;

afterEach(() => {
  http.request = originalHttpRequest;
  global.fetch = originalFetch;
  aiConfigService.listConfigs = originalListConfigs;
});

function installMockHttpRequest(responder) {
  const captured = [];
  http.request = (options, callback) => {
    const req = new EventEmitter();
    const bodyChunks = [];
    req.destroyed = false;
    req.write = (chunk) => {
      bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    };
    req.destroy = () => {
      req.destroyed = true;
    };
    req.end = () => {
      const rawBody = Buffer.concat(bodyChunks).toString('utf-8');
      captured.push({ options, rawBody });
      const res = new EventEmitter();
      res.statusCode = 200;
      process.nextTick(() => {
        responder({ req, res, options, rawBody, index: captured.length - 1 }, callback);
      });
    };
    return req;
  };
  return captured;
}

describe('OpenAI-compatible SSE, URL, credential, and /models discovery hardening', () => {
  it('flushes trailing SSE data frames that omit a final newline on stream EOF', async () => {
    installMockHttpRequest(({ res }, cb) => {
      res.statusCode = 200;
      cb(res);
      res.emit('data', Buffer.from('data: {"choices":[{"delta":{"content":"{\\"shots\\":["}}]}\n\n'));
      // Final JSON closing token arrives without a trailing \n before EOF
      res.emit('data', Buffer.from('data: {"choices":[{"delta":{"content":"{\\"id\\":1}]}"}}]}'));
      res.emit('end');
    });

    const out = await aiClient.postJSONStream('http://gateway.local/v1/chat/completions', {}, { model: 'deepseek-v3.2' });
    assert.equal(out.status, 200);
    assert.equal(out.body, '{"shots":[{"id":1}]}');
  });

  it('decodes multi-byte UTF-8 Chinese characters split across TCP Buffer chunks without U+FFFD corruption', async () => {
    const frameBuf = Buffer.from('data: {"choices":[{"delta":{"content":"星渡短剧分镜"}}]}\n\ndata: [DONE]\n\n', 'utf-8');
    // Split right inside the 3-byte UTF-8 sequence of "星"
    const idx = frameBuf.indexOf(Buffer.from('星', 'utf-8'));
    const part1 = frameBuf.subarray(0, idx + 1);
    const part2 = frameBuf.subarray(idx + 1, idx + 5);
    const part3 = frameBuf.subarray(idx + 5);

    installMockHttpRequest(({ res }, cb) => {
      res.statusCode = 200;
      cb(res);
      res.emit('data', part1);
      res.emit('data', part2);
      res.emit('data', part3);
      res.emit('end');
    });

    const out = await aiClient.postJSONStream('http://gateway.local/v1/chat/completions', {}, { model: 'deepseek-v3.2' });
    assert.equal(out.body, '星渡短剧分镜');
    assert.equal(out.body.includes('\uFFFD'), false);
  });

  it('rejects HTTP-200 in-band SSE error envelopes and HTTP-200 JSON error envelopes instead of swallowing them', async () => {
    installMockHttpRequest(({ res }, cb) => {
      res.statusCode = 200;
      cb(res);
      res.emit('data', Buffer.from('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'));
      res.emit('data', Buffer.from('data: {"error":{"message":"Quota exhausted","code":"insufficient_quota"}}\n\n'));
      res.emit('end');
    });

    await assert.rejects(
      () => aiClient.postJSONStream('http://gateway.local/v1/chat/completions', {}, { model: 'gpt-5.4' }),
      /Quota exhausted \(insufficient_quota\)/
    );

    installMockHttpRequest(({ res }, cb) => {
      res.statusCode = 200;
      cb(res);
      res.emit('data', Buffer.from(JSON.stringify({ error: { message: 'Invalid token on 200 proxy' } })));
      res.emit('end');
    });

    await assert.rejects(
      () => aiClient.postJSONNonStream('http://gateway.local/v1/chat/completions', {}, { model: 'gpt-5.4-mini' }),
      /Invalid token on 200 proxy/
    );
  });

  it('triggers generateText max_tokens auto-retry even when a gateway wraps a max_tokens error inside HTTP 200', async () => {
    const captured = installMockHttpRequest(({ res, index }, cb) => {
      res.statusCode = 200;
      cb(res);
      if (index === 0) {
        res.emit(
          'data',
          Buffer.from(
            JSON.stringify({
              error: {
                message: 'invalid parameter max_tokens: expected a value <= 8192, got 16384',
                code: 'invalid_parameter',
              },
            })
          )
        );
        res.emit('end');
        return;
      }
      res.emit('data', Buffer.from('data: {"choices":[{"delta":{"content":"重试成功"}}]}\n\ndata: [DONE]\n\n'));
      res.emit('end');
    });

    aiConfigService.listConfigs = () => [
      {
        id: 1,
        service_type: 'text',
        is_active: true,
        is_default: true,
        provider: 'xindu',
        base_url: 'http://gateway.local/v1/chat/completions',
        api_key: '  Bearer sk-xindu-clean\r\n  ',
        model: ['deepseek-v3.2'],
        default_model: 'deepseek-v3.2',
      },
    ];

    const log = { info() {}, warn() {}, error() {} };
    const content = await aiClient.generateText(null, log, 'text', '生成第一集剧本', 'system', {
      max_tokens: 16384,
    });

    assert.equal(content, '重试成功');
    assert.equal(captured.length, 2);
    // Deduped /chat/completions and sanitized Bearer key
    assert.equal(captured[0].options.path, '/v1/chat/completions');
    assert.equal(captured[0].options.headers.Authorization, 'Bearer sk-xindu-clean');
    assert.equal(JSON.parse(captured[0].rawBody).max_tokens, 16384);
    assert.equal(JSON.parse(captured[1].rawBody).max_tokens, 8192);
  });

  it('normalizes OpenAI base URLs and chat endpoints in both aiClient and Mastra resolveTextModel', async () => {
    assert.equal(
      aiClient.buildChatUrl({ base_url: 'https://xindu.xyz/v1', endpoint: '' }),
      'https://xindu.xyz/v1/chat/completions'
    );
    assert.equal(
      aiClient.buildChatUrl({ base_url: 'https://xindu.xyz/v1/chat/completions/', endpoint: '' }),
      'https://xindu.xyz/v1/chat/completions'
    );
    assert.equal(
      aiClient.buildChatUrl({ base_url: 'https://xindu.xyz/v1/', endpoint: '/v1/chat/completions' }),
      'https://xindu.xyz/v1/chat/completions'
    );
    assert.equal(
      aiClient.buildChatUrl({ base_url: 'https://open.bigmodel.cn/api/paas/v4', endpoint: '/chat/completions' }),
      'https://open.bigmodel.cn/api/paas/v4/chat/completions'
    );

    const { resolveTextModel } = await import('../src/mastra/model.mjs');
    const stubDb = {
      prepare() {
        return {
          get() {
            return {
              id: 7,
              base_url: 'https://xindu.xyz/v1/chat/completions/',
              api_key: ' Bearer sk-mastra-key\n',
              model: '["deepseek-v3.2","gpt-5.4"]',
              default_model: 'deepseek-v3.2',
            };
          },
        };
      },
    };
    const resolved = resolveTextModel(stubDb);
    assert.equal(resolved.ok, true);
    assert.equal(resolved.model.url, 'https://xindu.xyz/v1');
    assert.equal(resolved.model.apiKey, 'sk-mastra-key');
    assert.equal(resolved.model.id, 'custom/deepseek-v3.2');
  });

  it('preserves Authorization on same-origin redirects, strips Authorization on cross-origin redirects, and filters inactive /models entries', async () => {
    const seenRequests = [];
    global.fetch = async (url, init) => {
      seenRequests.push({ url, headers: { ...(init?.headers || {}) }, redirect: init?.redirect });
      if (url === 'https://xindu.xyz/v1/models') {
        return {
          status: 307,
          ok: false,
          headers: new Map([['location', 'https://xindu.xyz/api/v1/models']]),
        };
      }
      if (url === 'https://xindu.xyz/api/v1/models') {
        return {
          status: 302,
          ok: false,
          headers: new Map([['location', 'https://cdn.thirdparty.example/public-models.json']]),
        };
      }
      if (url === 'https://cdn.thirdparty.example/public-models.json') {
        return {
          status: 200,
          ok: true,
          async json() {
            return {
              data: [
                { id: 'deepseek-v3.2', available: true },
                { id: 'gpt-5.4' },
                { id: 'retired-alpha', available: false },
                { id: 'retired-beta', deprecated: true },
                { id: 'retired-gamma', deprecated_at: '2026-10-01T00:00:00Z' },
                { id: 'retired-delta', status: 'offline' },
                { id: 'gpt-5.4' },
              ],
            };
          },
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const result = await aiConfigService.fetchRemoteModels({
      provider: 'xindu',
      base_url: 'https://xindu.xyz/v1/chat/completions',
      api_key: 'Bearer sk-secret-token\r\n',
      service_type: 'text',
    });

    assert.equal(result.source, 'openai_models');
    assert.deepEqual(result.models, ['deepseek-v3.2', 'gpt-5.4']);
    assert.equal(seenRequests.length, 3);
    // Hop 0 & Hop 1 (same origin https://xindu.xyz): Authorization preserved
    assert.equal(seenRequests[0].headers.Authorization, 'Bearer sk-secret-token');
    assert.equal(seenRequests[1].headers.Authorization, 'Bearer sk-secret-token');
    // Hop 2 (cross-origin https://cdn.thirdparty.example): Authorization stripped!
    assert.equal('Authorization' in seenRequests[2].headers, false);
  });

  it('surfaces HTTP-200 error envelopes from /v1/models instead of returning an empty list', async () => {
    global.fetch = async () => ({
      status: 200,
      ok: true,
      async json() {
        return { error: { message: 'Token expired', code: 'invalid_api_key' } };
      },
    });

    await assert.rejects(
      () =>
        aiConfigService.fetchRemoteModels({
          provider: 'xindu',
          base_url: 'https://xindu.xyz/v1',
          api_key: 'sk-expired',
          service_type: 'text',
        }),
      /Token expired \(invalid_api_key\)/
    );
  });
});

describe('Xindu provider preset & domain validation', () => {
  it('validates official https://xindu.xyz URLs strictly and rejects lookalikes', () => {
    assert.equal(openaiCompat.isXinduUrl('https://xindu.xyz/v1'), true);
    assert.equal(openaiCompat.isXinduUrl('https://api.xindu.xyz/v1'), true);
    assert.equal(openaiCompat.isXinduUrl('https://xindu.xyz.evil.com/v1'), false);
    assert.equal(openaiCompat.isXinduUrl('https://xindu.xyz@evil.com/v1'), false);
    assert.equal(openaiCompat.isXinduUrl('http://xindu.xyz/v1'), false);
    assert.equal(openaiCompat.isXinduUrl('https://xindu.xyz:8443/v1'), false);
    assert.equal(openaiCompat.isXinduConfig({ provider: 'xindu', base_url: 'http://127.0.0.1:8080/v1' }), true);
    assert.equal(openaiCompat.isXinduConfig({ provider: 'openai', base_url: 'https://xindu.xyz/v1' }), true);
    assert.equal(openaiCompat.isXinduConfig({ provider: 'openai', base_url: 'https://xindu.xyz.evil.com/v1' }), false);
  });

  it('validates Xindu connectivity via normalized /chat/completions and defaults to deepseek-v3.2', async () => {
    const calls = [];
    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return {
        status: 200,
        ok: true,
        async json() {
          return { choices: [{ message: { content: 'Hi' } }] };
        },
      };
    };

    await aiConfigService.testConnection({
      provider: 'xindu',
      base_url: 'https://xindu.xyz/v1/',
      api_key: '  sk-xindu-test  ',
      model: [],
      service_type: 'text',
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://xindu.xyz/v1/chat/completions');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-xindu-test');
    assert.equal(JSON.parse(calls[0].init.body).model, 'deepseek-v3.2');
  });

  it('ships a sanitized Xindu-星渡.json preset with verified model IDs only', () => {
    const presetPath = path.resolve(__dirname, '..', '..', '各大平台中转站配置', 'Xindu-星渡.json');
    const items = JSON.parse(fs.readFileSync(presetPath, 'utf-8'));
    assert.equal(Array.isArray(items), true);
    assert.equal(items.length, 1);
    const entry = items[0];
    assert.equal(entry.service_type, 'text');
    assert.equal(entry.provider, 'xindu');
    assert.equal(entry.api_protocol, 'openai');
    assert.equal(entry.base_url, 'https://xindu.xyz/v1');
    assert.equal(entry.api_key, '');
    assert.equal(entry.is_default, false);
    assert.equal(entry.is_active, true);
    assert.equal(entry.default_model, 'deepseek-v3.2');
    assert.deepEqual(entry.model, [
      'deepseek-v3.2',
      'gpt-5.4',
      'gpt-5.4-mini',
      'claude-sonnet-4-6',
      'claude-opus-4-6',
      'gemini-2.5-pro',
      'gemini-2.5-flash',
    ]);
  });
});
