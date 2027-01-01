const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');

const service = require('../src/services/aiConfigService');
const aiClient = require('../src/services/aiClient');
const preset = require('../../各大平台中转站配置/AIAPI-海外.json');

const log = { info() {}, warn() {}, error() {}, debug() {} };
const [entry] = preset;

async function withServer(handler, run) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const request = { method: req.method, path: req.url, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null };
      requests.push(request);
      handler(request, res);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/v1`, requests);
  } finally {
    server.close();
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
}

describe('AI API (aiapi.network) provider', () => {
  it('ships one opt-in text preset without a key', () => {
    assert.equal(preset.length, 1);
    assert.equal(entry.service_type, 'text');
    assert.equal(entry.provider, 'aiapi-network');
    assert.equal(entry.api_protocol, 'openai');
    assert.equal(entry.base_url, 'https://api.aiapi.network/v1');
    assert.equal(entry.api_key, '');
    assert.equal(entry.is_default, false);
    assert.ok(entry.model.includes(entry.default_model));
  });

  it('lists only text models for a text config, and leaves other providers unchanged', async () => {
    const data = [
      { id: 'text-model', type: 'text' },
      { id: 'image-model', type: 'image' },
      { id: 'video-model', type: 'video' },
      { id: 'embedding-model', type: 'embeddings' },
    ];
    await withServer((req, res) => json(res, 200, { object: 'list', data }), async (base_url, requests) => {
      const opts = { service_type: 'text', provider: 'aiapi-network', base_url, api_key: 'test-key' };
      assert.deepEqual((await service.fetchRemoteModels(opts)).models, ['text-model']);
      assert.equal(requests[0].path, '/v1/models');
      assert.equal(requests[0].auth, 'Bearer test-key');
      const other = await service.fetchRemoteModels({ ...opts, provider: 'openai' });
      assert.deepEqual(other.models, data.map((m) => m.id));
    });
  });

  it('shows the API error message when the key is wrong', async () => {
    const error = { type: 'authentication_error', code: 'invalid_api_key', message: 'The API key is not valid.' };
    await withServer((req, res) => json(res, 401, { error }), async (base_url) => {
      const opts = { service_type: 'text', provider: 'aiapi-network', base_url, api_key: 'wrong', model: entry.model };
      await assert.rejects(service.fetchRemoteModels(opts), /The API key is not valid/);
      await assert.rejects(service.testConnection(opts), /401 - The API key is not valid/);
    });
  });

  it('imports the preset and streams a JSON script through the existing client', async () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE ai_service_configs (
      id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
      default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
      created_at, updated_at, deleted_at
    )`);
    try {
      await withServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        for (const content of ['{"title":', '"测试"}']) {
          res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`);
        }
        res.end('data: [DONE]\n\n');
      }, async (base_url, requests) => {
        service.createConfig(db, log, { ...entry, base_url, api_key: 'test-key' });
        const text = await aiClient.generateText(db, log, 'text', '写一个标题', '只返回 JSON', { json_mode: true });
        assert.deepEqual(JSON.parse(text), { title: '测试' });
        const [{ path, auth, body }] = requests;
        assert.equal(path, '/v1/chat/completions');
        assert.equal(auth, 'Bearer test-key');
        assert.equal(body.model, entry.default_model);
        assert.equal(body.stream, true);
        assert.deepEqual(body.response_format, { type: 'json_object' });
        assert.equal(body.reasoning_effort, 'none');
      });
    } finally {
      db.close();
    }
  });

  it('turns thinking off for the preset models only, and leaves other providers unchanged', async () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE ai_service_configs (
      id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
      default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
      created_at, updated_at, deleted_at
    )`);
    try {
      await withServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'ok' } }] })}\n\n`);
        res.end('data: [DONE]\n\n');
      }, async (base_url, requests) => {
        const cases = [
          ...entry.model.map((model) => ['aiapi-network', model, 'none']),
          ['aiapi-network', 'another-model', undefined],
          ['openai', 'deepseek-v4.1-flash', undefined],
        ];
        for (const [provider, model, expected] of cases) {
          db.exec('DELETE FROM ai_service_configs');
          service.createConfig(db, log, { ...entry, provider, base_url, api_key: 'test-key', model: [model], default_model: model });
          await aiClient.generateText(db, log, 'text', 'prompt', '', { max_tokens: 300 });
          await aiClient.streamGenerateText(db, log, 'text', 'prompt', '', { max_tokens: 300 }, () => {});
          const sent = requests.splice(0);
          assert.equal(sent.length, 2);
          for (const { body } of sent) {
            assert.equal(body.model, model);
            assert.equal(body.reasoning_effort, expected);
          }
        }
      });
    } finally {
      db.close();
    }
  });
});
