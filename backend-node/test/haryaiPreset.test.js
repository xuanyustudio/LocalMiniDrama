const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const service = require('../src/services/aiConfigService');
const image = require('../src/services/imageClient');
const video = require('../src/services/videoClient');
const preset = require('../../各大平台中转站配置/HaryAI-海外.json');

const log = { info() {}, warn() {}, error() {}, debug() {} };
const entry = (type) => preset.find((c) => c.service_type === type);
const FRAME = 'https://example.org/frame.png';

function importPreset(overrides = {}) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE ai_service_configs (
    id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
    default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
    created_at, updated_at, deleted_at
  )`);
  for (const c of preset) service.createConfig(db, log, { ...c, api_key: 'test-key', ...overrides });
  return db;
}

test('HaryAI preset has no key, no default flag, and imports unchanged', () => {
  assert.deepEqual(preset.map((c) => c.service_type), ['text', 'image', 'storyboard_image', 'video']);
  assert.ok(preset.every((c) => !c.api_key && !c.is_default && c.model.includes(c.default_model)));
  const db = importPreset();
  try {
    for (const c of preset) {
      const [record] = service.listConfigs(db, c.service_type);
      for (const key of ['api_protocol', 'base_url', 'endpoint', 'default_model', 'model']) {
        assert.deepEqual(record[key], c[key]);
      }
    }
  } finally {
    db.close();
  }
});

test('HaryAI video: submits once, then polls the same task id', async (t) => {
  const db = importPreset();
  const base = entry('video').base_url + '/contents/generations/tasks';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push({ method, url: String(url), body: opts.body && JSON.parse(opts.body) });
    return Response.json(method === 'POST'
      ? { id: 'task-1' }
      : { id: 'task-1', status: 'succeeded', content: { video_url: 'https://example.org/clip.mp4' } });
  });
  try {
    const job = await video.callVideoApi(db, log, {
      prompt: 'a lake', duration: 5, aspect_ratio: '9:16', resolution: '720p',
      first_frame_url: FRAME, last_frame_url: FRAME + '?last', video_gen_id: 1,
    });
    assert.equal(job.task_id, 'task-1');
    const config = { ...entry('video'), api_key: 'test-key' };
    const done = await video.pollVideoTask(null, log, 1, job.task_id, config, 1, 1);
    assert.equal(done.video_url, 'https://example.org/clip.mp4');
    assert.deepEqual(calls.map((c) => [c.method, c.url]), [['POST', base], ['GET', base + '/task-1']]);
    const { body } = calls[0];
    assert.equal(body.model, entry('video').default_model);
    assert.equal(body.duration, 5);
    assert.equal(body.resolution, '720p');
    assert.deepEqual(body.content.slice(1).map((p) => p.role), ['first_frame', 'last_frame']);
  } finally {
    db.close();
  }
});

test('HaryAI video: every preset model sends reference images as reference_image', async (t) => {
  const db = importPreset();
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return Response.json({ id: 'task-1' });
  });
  try {
    for (const model of entry('video').model) {
      await video.callVideoApi(db, log, {
        prompt: 'a lake', model, duration: 5, reference_urls: [FRAME, FRAME + '?second'], video_gen_id: 1,
      });
      const body = bodies.pop();
      assert.equal(body.model, model);
      assert.deepEqual(body.content.slice(1).map((p) => p.role), ['reference_image', 'reference_image']);
    }
  } finally {
    db.close();
  }
});

test('HaryAI images: one request per image, references in `image`', async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      requests.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: [{ url: 'https://example.org/out.png' }] }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const db = importPreset({ base_url: `http://127.0.0.1:${server.address().port}/v1` });
  const ref = 'data:image/png;base64,AAAA';
  try {
    for (const imageServiceType of ['image', 'storyboard_image']) {
      for (const model of entry(imageServiceType).model) {
        const out = await image.callImageApi(db, log, {
          prompt: 'a lake', model, size: '1920x1080', image_gen_id: 1, imageServiceType, reference_image_urls: [ref],
        });
        assert.equal(out.image_url, 'https://example.org/out.png');
        assert.equal(requests.length, 1);
        const { path, auth, body } = requests.pop();
        assert.equal(path, '/v1/images/generations');
        assert.equal(auth, 'Bearer test-key');
        assert.equal(body.model, model);
        assert.deepEqual(body.image, [ref]);
      }
    }
  } finally {
    db.close();
    server.close();
  }
});
