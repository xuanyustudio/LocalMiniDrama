const { describe, it, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const aiConfigService = require('../src/services/aiConfigService');
const videoClient = require('../src/services/videoClient');
const videoService = require('../src/services/videoService');
const [preset] = require('../../各大平台中转站配置/loopling-海外.json');

const API = 'https://loopling.ai/v1';
const log = { info() {}, warn() {}, error() {} };
const model = (id, min, max, extra) => ({ id, object: 'model', type: 'video', available: true, constraints: { duration_seconds: { min, max } }, ...extra });
const MODELS = { object: 'list', data: [
  model('seedance-2.6-flash', 4, 30),
  model('happywan', 2, 45),
  model('kling-4.0', 4, 30, { available: false }),
  { id: 'nano-banana-3', object: 'model', type: 'image', available: true, constraints: {} },
] };
const queued = { id: 'vgen_1', object: 'video.generation', status: 'queued', model: 'seedance-2.6-flash', estimated_seconds: 0.01, deadline_at: '2026-12-23T08:30:00Z' };
const done = { ...queued, status: 'succeeded', usd_payg_charged: 0.4, video: { url: 'https://media.invalid/clip.mp4?signature=1' } };
const refusal = (status, message) => Response.json({ error: { type: 'some_error', code: 'some_code', message, request_id: 'req_1' } }, { status });

describe('loopling 视频', () => {
  let db, config, calls, answer, fileAnswer, storage, uploading;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE ai_service_configs (id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
        default_model, endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at, deleted_at);
      CREATE TABLE video_generations (id INTEGER PRIMARY KEY, provider, prompt, model, duration, aspect_ratio, resolution, seed,
        image_url, first_frame_url, last_frame_url, reference_image_urls, video_url, local_path, status, task_id, provider_task_id,
        storyboard_id, drama_id, error_msg, created_at, updated_at, completed_at, deleted_at);
      INSERT INTO video_generations (id, status) VALUES (1, 'processing');
    `);
    const { endpoint, query_endpoint, ...entry } = preset;
    aiConfigService.createConfig(db, log, { ...entry, api_key: 'lpl-fixture' });
    config = videoClient.getDefaultVideoConfig(db, 'seedance-2.6-flash');
    storage = fs.mkdtempSync(path.join(os.tmpdir(), 'loopling-'));
    fs.writeFileSync(path.join(storage, 'main.png'), 'png');
    calls = [];
    uploading = 0;
    answer = () => Response.json(done);
    fileAnswer = (id) => ({ id });
    mock.method(globalThis, 'fetch', async (url, init = {}) => {
      const call = { url, method: init.method || 'GET', headers: init.headers, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body };
      calls.push(call);
      if (url === API + '/models') return Response.json(MODELS);
      if (url === API + '/files') {
        const id = 'file_' + calls.filter((c) => c.url === url).length;
        assert.equal(++uploading, 1, '同一时间只传一张');
        await new Promise((resolve) => setTimeout(resolve, 5));
        uploading--;
        return Response.json(fileAnswer(id), { status: 201 });
      }
      return answer(call);
    });
  });
  afterEach(() => { mock.restoreAll(); db.close(); fs.rmSync(storage, { recursive: true }); });

  const prepare = (opts) => videoClient.callVideoApi(db, log, {
    model: 'seedance-2.6-flash', prompt: '灯亮了', duration: 5, resolution: '480p', aspect_ratio: '9:16', video_gen_id: 1,
    files_base_url: 'http://localhost:5679/static', storage_local_path: storage, ...opts,
  });
  const poll = (taskId, attempts = 5000) => videoClient.pollVideoTask(db, log, 1, taskId, config, attempts, 1);
  const stored = () => db.prepare('SELECT provider_task_id FROM video_generations WHERE id = 1').get().provider_task_id;
  const submits = () => calls.filter((c) => c.url === API + '/video/generations');

  it('本地首帧先上传，再提交、轮询、取回成片', async () => {
    answer = (call) => call.method === 'POST' ? Response.json(queued, { status: 202 }) : Response.json(done);
    const { task_id } = await prepare({ first_frame_url: '/static/main.png' });
    assert.equal(submits().length, 0, '提交单入库之前不得发出');
    assert.deepEqual(await poll(task_id), { video_url: done.video.url });

    const [submit] = submits();
    assert.match(submit.headers['Idempotency-Key'], /^[\w-]{36}$/);
    assert.deepEqual(submit.body, { model: 'seedance-2.6-flash', prompt: '灯亮了', duration: 5, resolution: '480p', aspect_ratio: '9:16',
      first_frame_url: 'file_1', metadata: { client: 'LocalMiniDrama' } });
    assert.equal(calls.at(-1).url, API + '/video/generations/vgen_1');
    assert.ok(calls.every((c) => c.headers.Authorization === 'Bearer lpl-fixture'));
    assert.equal(stored(), 'vgen_1');
  });

  it('上传没有返回文件 ID 就不提交', async () => {
    fileAnswer = () => ({ object: 'file' });
    const { task_id, error } = await prepare({ first_frame_url: '/static/main.png' });
    assert.equal(task_id, undefined);
    assert.match(error, /未提交，未计费。上传图片后没有收到文件 ID/);
  });

  it('批量生成时本地图片逐张上传', async () => {
    const jobs = await Promise.all([1, 2, 3].map(() => prepare({ first_frame_url: '/static/main.png' })));
    assert.deepEqual(jobs.map((job) => job.error), [undefined, undefined, undefined]);
  });

  it('首尾帧与参考图二选一，时长收进模型范围', async () => {
    const body = async (opts) => JSON.parse((await prepare(opts)).task_id.slice('loopling-submit:'.length)).body;
    const [a, b, c] = ['a', 'b', 'c'].map((n) => `https://cdn.example.com/${n}.png`);

    const classic = await body({ first_frame_url: a, last_frame_url: b, reference_urls: [a, b], duration: 2.4 });
    assert.deepEqual([classic.first_frame_url, classic.last_frame_url, classic.reference_image_urls, classic.duration], [a, b, undefined, 4]);
    const omni = await body({ first_frame_url: a, image_url: a, reference_urls: [a, b, c] });
    assert.deepEqual([omni.first_frame_url, omni.reference_image_urls], [undefined, [a, b, c]]);
    const text = await body({ model: 'happywan', duration: 2.4 });
    assert.deepEqual([text.first_frame_url, text.reference_image_urls, text.duration], [undefined, undefined, 2]);
  });

  it('传统模式的分镜图不会因为带了参考图而丢掉', async () => {
    db.prepare(`UPDATE video_generations SET model = 'seedance-2.6-flash', prompt = '灯亮了', first_frame_url = 'https://cdn.example.com/a.png',
      reference_image_urls = '["https://cdn.example.com/a.png"]'`).run();
    answer = () => refusal(402, 'Balance too low');
    await videoService.processVideoGeneration(db, log, 1);
    assert.equal(submits()[0].body.first_frame_url, 'https://cdn.example.com/a.png');
    const row = videoService.getById(db, 1);
    assert.match(row.error_msg, /HTTP 402.*Balance too low/);
    assert.equal(row.can_resume_poll, false, '明确被拒的请求没有任务可查');
  });

  for (const [name, unclear] of [
    ['断线', () => { throw new TypeError('fetch failed'); }],
    ['网关页面', () => new Response('<html>Bad gateway</html>', { status: 502 })],
    ['500', () => refusal(500, 'Something went wrong')],
    ['409', () => refusal(409, 'Still being accepted')],
  ]) {
    it(`${name}后用同一个幂等键重发同一请求`, async () => {
      const { task_id } = await prepare();
      answer = () => {
        const slip = JSON.parse(stored().slice('loopling-submit:'.length));
        assert.equal(slip.key, submits().at(-1).headers['Idempotency-Key'], '幂等键须先于请求入库');
        return submits().length === 1 ? unclear() : Response.json(done);
      };
      assert.deepEqual(await poll(task_id), { video_url: done.video.url });
      const [first, second] = submits();
      assert.equal(submits().length, 2);
      assert.equal(second.headers['Idempotency-Key'], first.headers['Idempotency-Key']);
      assert.deepEqual(second.body, first.body);
    });
  }

  it('结果一直未知时保留提交单，「继续查询」接着重发；其间被拒也不当作未受理', async () => {
    const { task_id } = await prepare();
    answer = () => { throw new TypeError('fetch failed'); };
    assert.match((await poll(task_id, 5)).error, /可能已受理.*继续查询/);
    const kept = stored();
    answer = () => refusal(402, 'Balance too low');
    assert.match((await poll(kept)).error, /Balance too low/);
    assert.equal(stored(), kept);
    answer = () => Response.json(done);
    assert.deepEqual(await poll(kept), { video_url: done.video.url });
    assert.equal(new Set(submits().map((c) => c.headers['Idempotency-Key'])).size, 1);
  });

  it('轮询到 deadline_at 之后，不受本地次数限制；失败时给出接口原文', async () => {
    let polls = 0;
    answer = () => Response.json(++polls < 20
      ? { ...queued, status: 'running', deadline_at: new Date(Date.now() + 60000).toISOString() }
      : { ...queued, status: 'failed', error: { code: 'provider_failed', message: 'The provider did not finish the render.' } });
    assert.match((await poll('vgen_1', 1)).error, /未计费.*did not finish the render/);
    assert.equal(polls, 20);
  });

  it('只列在售视频模型；密钥只发往 loopling.ai', async () => {
    const remote = await aiConfigService.fetchRemoteModels({ ...preset, api_key: 'Bearer lpl-fixture\n' });
    assert.deepEqual(remote.models, ['seedance-2.6-flash', 'happywan']);
    assert.equal(calls.at(-1).headers.Authorization, 'Bearer lpl-fixture');
    answer = () => refusal(401, 'Invalid API key');
    await assert.rejects(aiConfigService.testConnection({ ...preset, api_key: 'wrong' }), /Invalid API key/);
    assert.equal(calls.at(-1).url, API + '/me');

    const before = calls.length;
    for (const base_url of ['https://loopling.example/v1', 'https://openrouter.ai/api/v1', 'https://api.imagine.art/v1']) {
      config.base_url = base_url;
      await assert.rejects(aiConfigService.testConnection(config), /loopling 的 Base URL/);
    }
    assert.match((await poll('vgen_1')).error, /Base URL/);
    assert.equal(calls.length, before);
  });

  it('预设不带密钥、不抢默认，接口路径自动补全', () => {
    assert.equal(preset.api_key, '');
    assert.equal(preset.is_default, false);
    assert.deepEqual([config.endpoint, config.query_endpoint], [preset.endpoint, preset.query_endpoint]);
  });
});
