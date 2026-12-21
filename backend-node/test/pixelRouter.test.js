const { test } = require('node:test');
const assert = require('node:assert/strict');
const video = require('../src/services/videoClient');
const api = require('../src/services/pixelRouter');
const preset = require('../../各大平台中转站配置/PixelRouter-海外.json');

test('Pixel Router preset and video recovery', async t => {
  const cfg = { ...preset.find(c => c.service_type === 'video'), api_key: 'pr_live_fixture' };
  assert.equal(video.resolveVideoProtocol(cfg), 'pixelrouter');
  assert.ok(preset.every(c => !c.api_key && !c.is_default));
  const id = 'live_' + '1'.repeat(36);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(opts.method);
    if (opts.method === 'POST') {
      assert.ok(opts.headers['Idempotency-Key']);
      return Response.json({ id, sandbox: false, status: 'pending' });
    }
    assert.ok(url.endsWith(id));
    return Response.json({ id, sandbox: false, status: 'completed', model: cfg.default_model,
      cost_usd: 0.5, type: 'video', output: 'https://example.org/clip' });
  });
  const job = await api.generate(cfg, 'video', cfg.default_model, 'lake', {});
  const result = await video.pollVideoTask(null, console, 1, job.task_id, cfg);
  assert.equal(result.video_url, 'https://example.org/clip');
  assert.deepEqual(calls, ['POST', 'GET']);
});

test('rejects local references before billing', async () => {
  const result = await api.generate({}, 'image', 'auto', 'lake', { reference_image_urls: ['private.jpg'] });
  assert.match(result.error, /HTTPS/);
});

test('imports all three service types and preserves the selected model', () => {
  const db = new (require('better-sqlite3'))(':memory:');
  const service = require('../src/services/aiConfigService');
  try {
    db.exec(`CREATE TABLE ai_service_configs (
      id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
      default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
      created_at, updated_at, deleted_at
    )`);
    assert.deepEqual(preset.map(c => c.service_type), ['image', 'storyboard_image', 'video']);
    for (const c of preset) {
      service.createConfig(db, { info() {} }, c);
      const [record] = service.listConfigs(db, c.service_type);
      assert.equal(record.api_protocol, 'pixelrouter');
      assert.equal(record.default_model, c.default_model);
      assert.deepEqual(record.model, c.model);
    }
  } finally {
    db.close();
  }
});
