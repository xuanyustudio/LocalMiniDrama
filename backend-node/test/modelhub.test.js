const { describe, it, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const aiConfigService = require('../src/services/aiConfigService');
const modelhub = require('../src/services/modelhub');
const videoClient = require('../src/services/videoClient');
const videoService = require('../src/services/videoService');
const [preset] = require('../../各大平台中转站配置/ModelHub.json');

const ORIGIN = 'https://modelhub.cc';
const log = { info() {}, warn() {}, error() {} };

function makeModelCard(id, { mediaType = 'video', durations = [4, 5, 10, 15], resolutions = ['480p', '720p', '1080p'], modes = ['first_last_frames', 'omni_reference'] } = {}) {
  return {
    id,
    object: 'model',
    media_type: mediaType,
    provider: 'router',
    parameters: [
      { name: 'model', type: 'string', required: true, default: id, accepted_values: [id] },
      { name: 'prompt', type: 'string', required: true, default: null, accepted_values: [] },
      { name: 'ratio', type: 'string', required: false, default: '9:16', accepted_values: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] },
      { name: 'resolution', type: 'string', required: false, default: '720p', accepted_values: resolutions },
      { name: 'duration', type: 'number', required: false, default: '5', accepted_values: durations.map(String) },
      { name: 'functionMode', type: 'string', required: false, default: 'omni_reference', accepted_values: modes },
    ],
  };
}

const MODELS_PAYLOAD = {
  data: [
    makeModelCard('seedance-2.0', { durations: [4, 5, 8, 10, 15] }),
    makeModelCard('seedance-2.0-mini', { durations: [4, 5, 8, 10, 15] }),
    makeModelCard('seedance-2.5', { durations: Array.from({ length: 27 }, (_, i) => i + 4) }),
    makeModelCard('seedance-2.5-flash', { durations: Array.from({ length: 27 }, (_, i) => i + 4), resolutions: ['480p', '720p'] }),
    makeModelCard('seedance-2.6', { durations: Array.from({ length: 27 }, (_, i) => i + 4), resolutions: ['720p', '1080p', '4k'] }),
    makeModelCard('seedance-2.6-flash', { durations: Array.from({ length: 27 }, (_, i) => i + 4) }),
    makeModelCard('happywan', { durations: Array.from({ length: 42 }, (_, i) => i + 4) }),
    makeModelCard('kling-4.5-preview', { durations: Array.from({ length: 42 }, (_, i) => i + 4), resolutions: ['1080p', '480p'], modes: ['first_last_frames'] }),
    makeModelCard('gpt-image-2', { mediaType: 'image' }),
    makeModelCard('seed-audio-1.5', { mediaType: 'audio' }),
  ],
};

const PRICING_PAYLOAD = {
  schema_version: '1.0',
  service: 'ModelHub',
  models: [
    { slug: 'seedance-2.6-flash', modality: 'video', unit: 'second' },
    { slug: 'seedance-2.0-mini', modality: 'video', unit: 'second' },
  ],
};

const errorResponse = (status, message, code = '-2000') =>
  Response.json({ error: { message, type: 'invalid_request_error', code } }, { status });

describe('ModelHub 视频服务商', () => {
  let db, config, calls, storage, submitHandler, pollHandler, authHandler;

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
    aiConfigService.createConfig(db, log, { ...entry, api_key: 'pk_fixture_key' });
    config = videoClient.getDefaultVideoConfig(db, 'seedance-2.6-flash');
    storage = fs.mkdtempSync(path.join(os.tmpdir(), 'modelhub-'));
    fs.writeFileSync(path.join(storage, 'frame.png'), Buffer.from('fake-png-bytes'));
    calls = [];

    submitHandler = () => Response.json({ task_id: 'vid_task_1001', status: 'queued' }, { status: 200 });
    pollHandler = () => Response.json({ task_id: 'vid_task_1001', status: 'completed', video_url: 'https://cdn.modelhub.cc/out/clip.mp4' });
    authHandler = () => Response.json({ object: 'list', data: [{ id: 'seedance-2.6-flash' }] });

    mock.method(globalThis, 'fetch', async (url, init = {}) => {
      const parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      const call = {
        url: String(url),
        method: init.method || 'GET',
        headers: init.headers || {},
        body: parsedBody,
      };
      calls.push(call);
      if (call.url.endsWith('/v1/models') && !call.url.includes('/openai/')) {
        return Response.json(MODELS_PAYLOAD);
      }
      if (call.url.endsWith('/api/pricing')) {
        return Response.json(PRICING_PAYLOAD);
      }
      if (call.url.endsWith('/openai/v1/models')) {
        return authHandler(call);
      }
      if (call.url.endsWith('/v1/videos/generations')) {
        return submitHandler(call);
      }
      if (call.url.includes('/v1/videos/tasks/')) {
        return pollHandler(call);
      }
      return errorResponse(404, 'Not found');
    });
  });

  afterEach(() => {
    mock.restoreAll();
    db.close();
    fs.rmSync(storage, { recursive: true, force: true });
  });

  const submit = (opts = {}) => videoClient.callVideoApi(db, log, {
    model: 'seedance-2.6-flash',
    prompt: '雨夜霓虹街道',
    duration: 5,
    resolution: '720P',
    aspect_ratio: '16:9',
    video_gen_id: 1,
    files_base_url: 'http://localhost:5679/static',
    storage_local_path: storage,
    ...opts,
  });

  const poll = (taskId, attempts = 10) => videoClient.pollVideoTask(db, log, 1, taskId, config, attempts, 1);

  it('预设不带密钥、不设为默认，并自动补全提交与查询端点', () => {
    assert.equal(preset.api_key, '');
    assert.equal(preset.is_default, false);
    assert.equal(preset.base_url, ORIGIN);
    assert.deepEqual([config.endpoint, config.query_endpoint], ['/v1/videos/generations', '/v1/videos/tasks/{taskId}']);
  });

  it('免 Key 拉取公开视频模型列表与实时定价，且按 Seedance 2.6/2.5/2.0 优先排序', async () => {
    const remote = await aiConfigService.fetchRemoteModels({
      provider: 'modelhub',
      api_protocol: 'modelhub',
      base_url: ORIGIN,
      service_type: 'video',
    });
    assert.equal(remote.source, 'modelhub_models');
    assert.deepEqual(remote.models, [
      'seedance-2.6-flash',
      'seedance-2.6',
      'seedance-2.5-flash',
      'seedance-2.5',
      'seedance-2.0-mini',
      'seedance-2.0',
      'happywan',
      'kling-4.5-preview',
    ]);
    assert.equal(calls.at(-1).url, `${ORIGIN}/v1/models`);
    assert.equal(calls.at(-1).headers.Authorization, undefined);

    const pricing = await modelhub.fetchPricing({ base_url: 'https://api.modelhub.cc/v1' });
    assert.equal(pricing.service, 'ModelHub');
    assert.equal(calls.at(-1).url, 'https://api.modelhub.cc/api/pricing');
    assert.equal(calls.at(-1).headers.Authorization, undefined);
  });

  it('测试连接走零成本 /openai/v1/models 校验 Key，且拒绝非 modelhub.cc 主机', async () => {
    await aiConfigService.testConnection({ ...preset, api_key: 'Bearer pk_valid_123\n' });
    assert.equal(calls.at(-1).url, `${ORIGIN}/openai/v1/models`);
    assert.equal(calls.at(-1).headers.Authorization, 'Bearer pk_valid_123');

    authHandler = () => errorResponse(401, '提交生成任务必须使用平台 API Key 或登录令牌', 'invalid_api_key');
    await assert.rejects(
      aiConfigService.testConnection({ ...preset, api_key: 'pk_bad' }),
      /平台 API Key/
    );

    const before = calls.length;
    for (const badBase of [
      'https://modelhub.cc.evil.com',
      'https://openrouter.ai/api/v1',
      'http://modelhub.cc',
      'https://modelhub.cc/openai/v1',
    ]) {
      await assert.rejects(
        aiConfigService.testConnection({ ...preset, base_url: badBase, api_key: 'pk_valid' }),
        /Base URL/
      );
    }
    assert.equal(calls.length, before, '非法主机不得发出任何网络请求');

    // 不误劫持自定义 provider 的 /openai/v1 或 /volcengine/api/v3
    assert.equal(modelhub.isModelHub({ provider: 'custom', base_url: 'https://api.modelhub.cc/openai/v1' }), false);
    assert.equal(modelhub.isModelHub({ provider: 'custom', base_url: 'https://api.modelhub.cc/volcengine/api/v3' }), false);
    assert.equal(modelhub.isModelHub({ provider: 'custom', base_url: 'https://modelhub.cc' }), true);
  });

  it('文生视频 JSON 提交、时长按模型范围收束、分辨率小写规范化', async () => {
    const res = await submit({ model: 'seedance-2.0-mini', duration: 25, resolution: '720P', aspect_ratio: '9:16' });
    assert.deepEqual(res, { task_id: 'vid_task_1001' });

    const submitCall = calls.find((c) => c.url === `${ORIGIN}/v1/videos/generations`);
    assert.equal(submitCall.headers.Authorization, 'Bearer pk_fixture_key');
    assert.deepEqual(submitCall.body, {
      model: 'seedance-2.0-mini',
      prompt: '雨夜霓虹街道',
      duration: 15,
      ratio: '9:16',
      resolution: '720p',
      functionMode: 'omni_reference',
    });
  });

  it('经典首尾帧传 first_last_frames 与 image_file_1 / image_file_2', async () => {
    const a = 'https://cdn.example.com/first.png';
    const b = 'https://cdn.example.com/last.png';
    const res = await submit({ first_frame_url: a, last_frame_url: b, reference_urls: [a, b], duration: 2 });
    assert.deepEqual(res, { task_id: 'vid_task_1001' });

    const submitCall = calls.find((c) => c.url === `${ORIGIN}/v1/videos/generations`);
    assert.deepEqual(submitCall.body, {
      model: 'seedance-2.6-flash',
      prompt: '雨夜霓虹街道',
      duration: 4,
      ratio: '16:9',
      resolution: '720p',
      functionMode: 'first_last_frames',
      image_file_1: a,
      image_file_2: b,
    });
  });

  it('本地图片自动通过 multipart/form-data 直传 image_file_1，读取失败则拒绝提交', async () => {
    const res = await submit({ first_frame_url: '/static/frame.png' });
    assert.deepEqual(res, { task_id: 'vid_task_1001' });

    const submitCall = calls.find((c) => c.url === `${ORIGIN}/v1/videos/generations`);
    assert.ok(submitCall.body instanceof FormData, '本地图片应走 multipart/form-data');
    assert.equal(submitCall.body.get('model'), 'seedance-2.6-flash');
    assert.equal(submitCall.body.get('functionMode'), 'first_last_frames');
    const filePart = submitCall.body.get('image_file_1');
    assert.ok(filePart && typeof filePart.arrayBuffer === 'function', 'image_file_1 应为二进制文件块');

    const fail = await submit({ first_frame_url: '/static/does-not-exist.png' });
    assert.equal(fail.task_id, undefined);
    assert.match(fail.error, /未提交/);
  });

  it('全能多图参考使用 omni_reference、映射 @图片N/@ImageN -> @image_file_N，并透传公网音频且跳过 asset://', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => `https://cdn.example.com/${n}.png`);
    await submit({
      prompt: '@图片1 的主角走向 @Image 2 的建筑，保留 @image_file_3 的光影',
      first_frame_url: a,
      image_url: a,
      reference_urls: [a, b, c],
      voice_reference_url: 'https://cdn.example.com/voice.mp3',
    });

    const submitCall = calls.find((x) => x.url === `${ORIGIN}/v1/videos/generations`);
    assert.deepEqual(submitCall.body, {
      model: 'seedance-2.6-flash',
      prompt: '@image_file_1 的主角走向 @image_file_2 的建筑，保留 @image_file_3 的光影',
      duration: 5,
      ratio: '16:9',
      resolution: '720p',
      functionMode: 'omni_reference',
      image_file_1: a,
      image_file_2: b,
      image_file_3: c,
      audio_file_1: 'https://cdn.example.com/voice.mp3',
    });

    calls.length = 0;
    await submit({
      prompt: '@图片1 与 @图片2',
      reference_urls: [a, b],
      voice_reference_url: 'asset://ark-voice-only',
    });
    const secondSubmit = calls.find((x) => x.url === `${ORIGIN}/v1/videos/generations`);
    assert.equal(secondSubmit.body.audio_file_1, undefined, '非公网 asset:// 音色 URI 不得发送');
  });

  it('kling-4.5-preview 仅允许 first_last_frames，超过 2 张参考图时明确报错不提交', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => `https://cdn.example.com/${n}.png`);
    const tooMany = await submit({ model: 'kling-4.5-preview', reference_urls: [a, b, c], duration: 40 });
    assert.equal(tooMany.task_id, undefined);
    assert.match(tooMany.error, /first_last_frames/);

    const ok = await submit({ model: 'kling-4.5-preview', duration: 40, resolution: '1080p' });
    assert.deepEqual(ok, { task_id: 'vid_task_1001' });
    const submitCall = calls.find((x) => x.url === `${ORIGIN}/v1/videos/generations`);
    assert.equal(submitCall.body.functionMode, 'first_last_frames');
    assert.equal(submitCall.body.duration, 40);
  });

  it('传统模式分镜图不会因同时存在 reference_image_urls 被 videoService 丢弃', async () => {
    db.prepare(`
      UPDATE video_generations
      SET model = 'seedance-2.6-flash', prompt = '镜头推进',
          first_frame_url = 'https://cdn.example.com/shot1.png',
          reference_image_urls = '["https://cdn.example.com/shot1.png"]'
      WHERE id = 1
    `).run();
    submitHandler = () => errorResponse(402, '平台积分余额不足', '-2012');

    await videoService.processVideoGeneration(db, log, 1);
    const submitCall = calls.find((c) => c.url === `${ORIGIN}/v1/videos/generations`);
    assert.equal(submitCall.body.functionMode, 'first_last_frames');
    assert.equal(submitCall.body.image_file_1, 'https://cdn.example.com/shot1.png');

    const row = videoService.getById(db, 1);
    assert.equal(row.status, 'failed');
    assert.match(row.error_msg, /HTTP 402.*积分余额不足/);
  });

  it('轮询支持状态流转、瞬态错误重试、多种成片 URL 字段与终态失败/超时提示', async () => {
    let step = 0;
    pollHandler = () => {
      step++;
      if (step === 1) return Response.json({ task_id: 'vid_task_1001', status: 'queued' });
      if (step === 2) return new Response('Bad Gateway', { status: 502 });
      if (step === 3) return Response.json({ task_id: 'vid_task_1001', status: 'processing' });
      return Response.json({ task_id: 'vid_task_1001', status: 'completed', outputs: { video_url: 'https://cdn.modelhub.cc/final.mp4' } });
    };
    assert.deepEqual(await poll('vid_task_1001', 10), { video_url: 'https://cdn.modelhub.cc/final.mp4' });
    assert.equal(step, 4);

    pollHandler = () => Response.json({ task_id: 'vid_task_1002', status: 'failed', error: { message: '内容审核未通过' } });
    const failed = await poll('vid_task_1002', 5);
    assert.match(failed.error, /自动退还.*内容审核未通过/);

    pollHandler = () => errorResponse(404, '任务不存在', '-2011');
    const notFound = await poll('vid_missing', 5);
    assert.match(notFound.error, /HTTP 404.*任务不存在/);

    pollHandler = () => Response.json({ task_id: 'vid_slow', status: 'processing' });
    const timedOut = await poll('vid_slow', 2);
    assert.match(timedOut.error, /继续查询/);
  });
});
