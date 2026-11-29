const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    writableEnded: false,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader() {},
    write() { return true; },
    end() { this.writableEnded = true; },
  };
}

// confirm/run_node 内部异步执行后才发响应，这里等响应体到达（本地假端点应在数百毫秒内）
async function waitForResponse(res) {
  for (let i = 0; i < 500 && !res.body; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const FAKE_AUDIO = Buffer.from('fake-free-canvas-audio-bytes');
const ttsRequests = [];

const ttsServer = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    ttsRequests.push({ path: req.url, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
    res.end(FAKE_AUDIO);
  });
});

describe('free canvas audio run', () => {
  const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-free-canvas-audio-'));
  const configId = require.resolve('../src/config');
  const realConfig = require('../src/config');
  require.cache[configId].exports = {
    ...realConfig,
    loadConfig: () => ({ app: { name: 'test' }, storage: { local_path: tmpStorage } }),
  };

  after(() => {
    require.cache[configId].exports = realConfig;
    ttsServer.close();
    fs.rmSync(tmpStorage, { recursive: true, force: true });
  });

  function openDb() {
    const db = new Database(':memory:');
    db.exec(fs.readFileSync(path.join(__dirname, '../migrations/01_init.sql'), 'utf8'));
    db.exec(fs.readFileSync(path.join(__dirname, '../migrations/24_free_canvases.sql'), 'utf8'));
    return db;
  }

  function insertTtsConfig(db, port) {
    db.prepare(
      `INSERT INTO ai_service_configs
        (service_type, provider, name, base_url, api_key, model, default_model, priority, is_default, is_active, created_at, updated_at)
       VALUES ('tts', 'openai', '假 TTS', ?, 'test-key', '["tts-1"]', 'tts-1', 0, 1, 1, ?, ?)`
    ).run(`http://127.0.0.1:${port}/v1`, new Date().toISOString(), new Date().toISOString());
  }

  it('keeps a confirmed audio node working end to end: text goes to the provider, mp3 lands under the storage root', async () => {
    await new Promise((resolve) => ttsServer.listen(0, '127.0.0.1', resolve));
    const port = ttsServer.address().port;

    const db = openDb();
    insertTtsConfig(db, port);
    const handlers = require('../src/routes/freeCanvas')(db, console);

    const created = mockRes();
    handlers.create({ body: { title: '配音画布' } }, created);
    const canvas = created.body.data;
    assert.equal(canvas.revision, 1);

    const applied = mockRes();
    handlers.command({
      params: { id: String(canvas.id) },
      body: {
        name: 'apply_ops',
        revision: 1,
        ops: [{ op: 'create_node', temp_id: 'a', type: 'audio', data: { text: '你好，画布。' } }],
      },
    }, applied);
    assert.equal(applied.statusCode, 200);
    const audioNode = applied.body.data.canvas.document.nodes.find((node) => node.type === 'audio');
    assert.ok(audioNode, 'audio node created');

    const marked = mockRes();
    handlers.command({
      params: { id: String(canvas.id) },
      body: { name: 'run_node', revision: applied.body.data.canvas.revision, node_ids: [audioNode.id], action: 'generate_audio' },
    }, marked);
    await waitForResponse(marked);
    assert.equal(marked.statusCode, 200);
    assert.equal(marked.body.data.pending, true);

    const confirmed = mockRes();
    handlers.confirm({
      params: { id: String(canvas.id) },
      body: { approved: true, revision: marked.body.data.revision },
    }, confirmed);
    await waitForResponse(confirmed);
    assert.equal(confirmed.statusCode, 200, `confirm failed: ${JSON.stringify(confirmed.body)}`);

    const saved = confirmed.body.data.canvas.document.nodes.find((node) => node.id === audioNode.id);
    assert.equal(saved.status, 'succeeded');
    assert.equal(saved.error, null);
    assert.match(saved.data.local_path, /^audio\/tts_sb.*\.mp3$/);

    const written = fs.readFileSync(path.join(tmpStorage, saved.data.local_path));
    assert.equal(written.equals(FAKE_AUDIO), true, 'provider audio bytes persisted');

    assert.equal(ttsRequests.length, 1, 'provider called exactly once');
    assert.equal(ttsRequests[0].path, '/v1/audio/speech');
    const providerBody = JSON.parse(ttsRequests[0].body);
    assert.equal(providerBody.input, '你好，画布。');
  });
});
